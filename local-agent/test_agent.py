"""
Simulated / Mock unit tests for Smart Electric Local Device Agent (Phase 4).

NOTE: All tests below use mock serial devices and temporary local HTTP servers.
They verify logic, validation, and security boundaries — NOT physical ESP USB hardware.
"""

from __future__ import annotations

import base64
import hashlib
from http.server import ThreadingHTTPServer
import json
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

AGENT_DIR = Path(__file__).resolve().parent
if str(AGENT_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_DIR))

import agent  # noqa: E402


class FakeSerialDevice:
    """Minimal mock pyserial.Serial replacement for disconnect & line-read tests."""

    def __init__(self, lines: list[bytes], fail_after: bool = True) -> None:
        self._lines = list(lines)
        self._fail_after = fail_after
        self.closed = False
        self.written: list[bytes] = []

    def readline(self) -> bytes:
        if self._lines:
            return self._lines.pop(0)
        if self._fail_after:
            raise OSError("Simulated USB cable unplugged")
        time.sleep(0.02)
        return b""

    def write(self, data: bytes) -> int:
        self.written.append(data)
        return len(data)

    def close(self) -> None:
        self.closed = True


class LocalAgentPureLogicTests(unittest.TestCase):
    def test_classify_usb_adapter(self) -> None:
        self.assertIn("CP210x", agent.classify_usb_adapter(0x10C4, 0xEA60))
        self.assertIn("CH340", agent.classify_usb_adapter(0x1A86, 0x7523))
        self.assertIn("FTDI", agent.classify_usb_adapter(0x0403, 0x6001))
        self.assertIn("Espressif Native USB", agent.classify_usb_adapter(0x303A, 0x1001))
        self.assertEqual(agent.classify_usb_adapter(None, None, "Generic USB Device"), "Generic USB Device")

    def test_parse_esptool_chip_info_esp32s3(self) -> None:
        sample = """
Detecting chip type... ESP32-S3
Chip is ESP32-S3 (revision v0.2)
Features: WiFi, BLE, Embedded Flash 8MB
MAC: 34:85:18:ab:cd:ef
Manufacturer: ef
Device: 4017
Detected flash size: 8MB
"""
        info = agent.parse_esptool_chip_info(sample)
        self.assertEqual(info["chip_family"], "ESP32")
        self.assertEqual(info["chip_target"], "esp32s3")
        self.assertEqual(info["revision"], "v0.2")
        self.assertEqual(info["mac_address"], "34:85:18:ab:cd:ef")
        self.assertEqual(info["flash_id"], "4017")
        self.assertEqual(info["flash_size"], "8MB")
        self.assertIsNone(info["inferred_dev_board"])

    def test_parse_esptool_chip_info_esp8266(self) -> None:
        sample = """
Detecting chip type... ESP8266
Chip is ESP8266EX
MAC: 5c:cf:7f:11:22:33
Device: 4016
Detected flash size: 4MB
"""
        info = agent.parse_esptool_chip_info(sample)
        self.assertEqual(info["chip_family"], "ESP8266")
        self.assertEqual(info["chip_target"], "esp8266")
        self.assertEqual(info["flash_size"], "4MB")
        self.assertIsNone(info["inferred_dev_board"])

    def _base_payload(self, raw: bytes = b"TEST_BIN_PAYLOAD") -> dict:
        return {
            "port": "COM3",
            "chip_target": "esp32s3",
            "detected_chip_target": "esp32s3",
            "filename": "firmware.bin",
            "flash_offset": "0x10000",
            "baud": 460800,
            "user_confirmed": True,
            "firmware_base64": base64.b64encode(raw).decode("ascii"),
            "expected_sha256": hashlib.sha256(raw).hexdigest(),
            "detected_flash_size": "4MB",
        }

    def test_validate_flash_request_accepts_valid_bin(self) -> None:
        ok, err, raw = agent.validate_flash_request(self._base_payload(), 16 * 1024 * 1024, False)
        self.assertTrue(ok)
        self.assertIsNone(err)
        self.assertEqual(raw, b"TEST_BIN_PAYLOAD")

    def test_validate_flash_request_rejects_zip_and_non_bin(self) -> None:
        p = self._base_payload()
        p["filename"] = "project-source.zip"
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("ZIP", err or "")

        p["filename"] = "firmware.elf"
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn(".bin", err or "")

    def test_validate_flash_request_rejects_chip_mismatch(self) -> None:
        p = self._base_payload()
        p["chip_target"] = "esp32"
        p["detected_chip_target"] = "esp8266"
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("Target mismatch", err or "")

    def test_validate_flash_request_rejects_bad_sha256(self) -> None:
        p = self._base_payload()
        p["expected_sha256"] = "0" * 64
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("SHA-256 mismatch", err or "")

    def test_validate_flash_request_rejects_invalid_port_and_offset(self) -> None:
        p = self._base_payload()
        p["port"] = "COM3; calc.exe"
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("Invalid serial port", err or "")

        p = self._base_payload()
        p["flash_offset"] = ""
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("flash_offset", err or "")

    def test_validate_flash_request_requires_confirmation_and_blocks_erase(self) -> None:
        p = self._base_payload()
        p["user_confirmed"] = False
        ok, _, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)

        p = self._base_payload()
        p["erase_flash"] = True
        p["confirm_erase_flash"] = True
        ok, err, _ = agent.validate_flash_request(p, 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("erase", (err or "").lower())

    def test_validate_flash_request_rejects_flash_overflow(self) -> None:
        p = self._base_payload(raw=b"x" * 1024)
        p["detected_flash_size"] = "4MB"
        p["flash_offset"] = "0x3FFF00"  # 4MB - 256B < 1024B
        ok, err, _ = agent.validate_flash_request(p, 16 * 1024 * 1024, False)
        self.assertFalse(ok)
        self.assertIn("exceeds detected flash size", err or "")

    def test_build_esptool_flash_command_is_safe(self) -> None:
        cmd = agent.build_esptool_flash_command("python", "COM4", "esp32s3", 460800, "0x10000", "fw.bin", verify=True)
        self.assertEqual(cmd[0:3], ["python", "-m", "esptool"])
        self.assertIn("--verify", cmd)
        self.assertNotIn("erase_flash", cmd)
        self.assertNotIn("burn_efuse", " ".join(cmd))

        with self.assertRaises(ValueError):
            agent.build_esptool_flash_command("python", "COM4 && whoami", "esp32", 115200, "0x1000", "fw.bin")

    def test_serial_monitor_manager_reads_and_handles_disconnect(self) -> None:
        fake = FakeSerialDevice([b"BOOT OK\r\n", b"READY\r\n"], fail_after=True)
        fake_serial_module = mock.MagicMock()
        fake_serial_module.Serial.return_value = fake

        mgr = agent.SerialMonitorManager()
        with mock.patch.dict(sys.modules, {"serial": fake_serial_module}):
            mgr.open("COM5", 115200)
            time.sleep(0.15)

        state = mgr.read(0)
        texts = [line["text"] for line in state["lines"]]
        self.assertIn("BOOT OK", texts)
        self.assertIn("READY", texts)
        self.assertFalse(state["connected"])
        self.assertIn("Serial disconnected", state["error"] or "")
        mgr.close()


class LocalAgentHttpSecurityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.token = "test-session-token-12345"
        cls.config = {
            "host": "127.0.0.1",
            "port": 0,
            "default_baud": 115200,
            "flash_baud": 460800,
            "max_firmware_bytes": 1024 * 1024,
            "allow_erase_flash": False,
            "allowed_origins": ["http://localhost:3000"],
        }
        cls.serial_mgr = agent.SerialMonitorManager()
        cls.flash_mgr = agent.FlashJobManager()
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0),
            agent.make_handler(cls.config, cls.token, cls.serial_mgr, cls.flash_mgr),
        )
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.serial_mgr.close()
        cls.server.shutdown()
        cls.server.server_close()

    def _req(self, path: str, method: str = "GET", headers: dict[str, str] | None = None, body: dict | None = None):
        url = f"http://127.0.0.1:{self.port}{path}"
        hdrs = dict(headers or {})
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            hdrs["Content-Type"] = "application/json"
        req = Request(url, method=method, headers=hdrs, data=data)
        return urlopen(req, timeout=5)

    def test_health_endpoint_ok_and_allowed_origin(self) -> None:
        with self._req("/api/health", headers={"Origin": "http://localhost:3000"}) as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), "http://localhost:3000")
            payload = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(payload["status"], "ok")
            self.assertEqual(payload["host"], "127.0.0.1")

    def test_disallowed_origin_returns_403(self) -> None:
        with self.assertRaises(HTTPError) as ctx:
            self._req("/api/health", headers={"Origin": "https://evil.example.com"})
        self.assertEqual(ctx.exception.code, 403)

    def test_missing_and_invalid_token_return_401(self) -> None:
        with self.assertRaises(HTTPError) as ctx:
            self._req("/api/ports")
        self.assertEqual(ctx.exception.code, 401)

        with self.assertRaises(HTTPError) as ctx2:
            self._req("/api/ports", headers={"Authorization": "Bearer wrong-token"})
        self.assertEqual(ctx2.exception.code, 401)

    def test_invalid_port_and_target_mismatch_return_400(self) -> None:
        hdrs = {"Authorization": f"Bearer {self.token}"}
        with self.assertRaises(HTTPError) as ctx:
            self._req("/api/identify", method="POST", headers=hdrs, body={"port": "BAD_PORT;"})
        self.assertEqual(ctx.exception.code, 400)

        raw = b"FAKEBIN"
        with self.assertRaises(HTTPError) as ctx2:
            self._req(
                "/api/flash",
                method="POST",
                headers=hdrs,
                body={
                    "port": "COM3",
                    "chip_target": "esp32",
                    "detected_chip_target": "esp8266",
                    "filename": "fw.bin",
                    "flash_offset": "0x10000",
                    "baud": 115200,
                    "user_confirmed": True,
                    "firmware_base64": base64.b64encode(raw).decode("ascii"),
                },
            )
        self.assertEqual(ctx2.exception.code, 400)

    def test_flash_status_authorized_returns_200(self) -> None:
        with self._req("/api/flash/status", headers={"Authorization": f"Bearer {self.token}"}) as resp:
            self.assertEqual(resp.status, 200)
            payload = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(payload["status"], "idle")

    def test_sqlite_endpoints_require_auth_and_work_with_token(self) -> None:
        with self.assertRaises(HTTPError) as ctx:
            self._req("/api/db/health")
        self.assertEqual(ctx.exception.code, 401)

        hdrs = {"Authorization": f"Bearer {self.token}"}
        with self._req("/api/db/health", headers=hdrs) as resp:
            self.assertEqual(resp.status, 200)
            health = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(health["engine"], "sqlite3")
            self.assertGreaterEqual(health["schema_version"], 1)

        # Path traversal attempt in build start must be rejected with 400
        with self.assertRaises(HTTPError) as ctx2:
            self._req(
                "/api/build/start",
                method="POST",
                headers=hdrs,
                body={"project_dir": "../../etc", "env_name": "esp32s3", "chip_target": "esp32s3"},
            )
        self.assertEqual(ctx2.exception.code, 400)


class LocalDatabaseTests(unittest.TestCase):
    def setUp(self) -> None:
        import tempfile
        from local_db import LocalDatabase

        self._tmp = tempfile.TemporaryDirectory()
        self.base = Path(self._tmp.name)
        self.db = LocalDatabase.from_base_dir(self.base, "data/test_iot.db")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_sqlite_initializes_and_migrations_are_idempotent(self) -> None:
        health = self.db.health()
        self.assertEqual(health["engine"], "sqlite3")
        self.assertEqual(health["schema_version"], 1)
        self.assertGreaterEqual(health["table_counts"]["projects"], 1)
        # Re-run initialize() to ensure migration idempotency
        self.db.initialize()
        self.assertEqual(self.db.health()["schema_version"], 1)

    def test_sqlite_project_device_and_record_crud(self) -> None:
        proj = self.db.upsert_project({
            "id": "test-proj-1",
            "name": "Kitchen 2-Relay",
            "board_profile_id": "esp32-s3-n16r8-board",
            "mcu_target": "esp32s3",
            "status": "provisional",
            "is_provisional": True,
            "data": {"relays": 2},
        })
        self.assertEqual(proj["id"], "test-proj-1")
        loaded = self.db.get_project("test-proj-1")
        self.assertIsNotNone(loaded)
        self.assertEqual(loaded["name"], "Kitchen 2-Relay")

        # SQL injection-like payload stays safely parameterized
        evil_name = "Room'; DROP TABLE projects; --"
        rec = self.db.upsert_record("homes", {"name": evil_name})
        self.assertEqual(rec["name"], evil_name)
        self.assertGreaterEqual(len(self.db.list_projects()), 1)

        dev = self.db.upsert_device({
            "device_id": "ESP32S3-UNIT-01",
            "name": "Bench Unit",
            "mcuModel": "esp32s3",
            "channelCount": 4,
        })
        self.assertEqual(dev["device_id"], "ESP32S3-UNIT-01")
        self.assertTrue(any(d["device_id"] == "ESP32S3-UNIT-01" for d in self.db.list_devices()))
        self.assertTrue(self.db.delete_device("ESP32S3-UNIT-01"))

    def test_sqlite_rejects_binary_blobs_and_invalid_collections(self) -> None:
        with self.assertRaises(ValueError):
            self.db.save_build({
                "chip_target": "esp32s3",
                "firmware_base64": "AAAA",
            })
        with self.assertRaises(ValueError):
            self.db.list_records("projects; DROP TABLE homes; --")

        bld = self.db.save_build({
            "chip_target": "esp32s3",
            "status": "pending_local_compile",
            "firmware_version": "0.2.0",
            "sha256": "a" * 64,
        })
        self.db.append_build_log(bld["id"], "Compiling main.cpp", "stdout")
        logs = self.db.get_build_logs(bld["id"])
        self.assertEqual(len(logs), 1)
        self.assertEqual(logs[0]["text"], "Compiling main.cpp")

    def test_safe_resolve_under_blocks_traversal(self) -> None:
        with self.assertRaises(ValueError):
            agent.safe_resolve_under(self.base / "data", "../secret.txt")
        safe = agent.safe_resolve_under(self.base / "data", "builds/myproj")
        self.assertTrue(str(safe).startswith(str((self.base / "data").resolve())))


if __name__ == "__main__":
    unittest.main()
