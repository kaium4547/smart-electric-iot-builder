"""
Smart Electric IoT Builder — Lightweight Windows Local Device Agent (Phase 4)

Security principles:
- Binds strictly to 127.0.0.1 (never public internet).
- Requires per-session Bearer token for all endpoints except GET /api/health.
- Validates Origin against explicit allowlist (agent_config.json).
- Strict operation allowlist; NEVER executes arbitrary shell commands from browser input.
- Never modifies eFuses or security settings.
- Never erases entire flash unless explicitly opted-in and confirmed.
- Rejects .zip / non-.bin files as firmware binaries.
"""

from __future__ import annotations

import base64
import collections
import datetime
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Optional
from urllib.parse import parse_qs, unquote, urlparse
import mimetypes

AGENT_DIR = Path(__file__).resolve().parent
if str(AGENT_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_DIR))

from local_db import LocalDatabase  # noqa: E402

AGENT_VERSION = "2.0.0"
BASE_DIR = AGENT_DIR
WORKSPACE_ROOT = BASE_DIR.parent
CONFIG_PATH = BASE_DIR / "agent_config.json"
DEFAULT_DB_REL_PATH = "data/smart_electric_iot.db"
BUILDS_ROOT = (WORKSPACE_ROOT / "data" / "builds").resolve()
DIST_DIR = (WORKSPACE_ROOT / "dist").resolve()

VALID_PORT_RE = re.compile(r"^(COM\d{1,3}|/dev/tty[A-Za-z0-9._-]+)$", re.IGNORECASE)
VALID_ENV_NAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
VALID_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,120}$")
VALID_OFFSET_RE = re.compile(r"^0x[0-9a-fA-F]{1,8}$")
VALID_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
ALLOWED_CHIPS = {"esp8266", "esp32", "esp32s2", "esp32s3", "esp32c2", "esp32c3", "esp32c6", "esp32h2"}
ALLOWED_BAUDS = {9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800, 921600}

USB_ADAPTER_MAP: dict[tuple[int, int], str] = {
    (0x10C4, 0xEA60): "Silicon Labs CP210x USB-to-UART",
    (0x10C4, 0xEA70): "Silicon Labs CP2105 Dual USB-to-UART",
    (0x1A86, 0x7523): "WCH CH340/CH341 USB-to-Serial",
    (0x1A86, 0x55D4): "WCH CH9102F USB-to-Serial",
    (0x0403, 0x6001): "FTDI FT232R USB-to-UART",
    (0x0403, 0x6015): "FTDI FT231X USB-to-UART",
    (0x303A, 0x1001): "Espressif Native USB Serial/JTAG",
    (0x303A, 0x0002): "Espressif ESP32-S2 Native USB",
}


def load_config() -> dict[str, Any]:
    defaults = {
        "host": "127.0.0.1",
        "port": 17842,
        "default_baud": 115200,
        "flash_baud": 460800,
        "max_firmware_bytes": 16 * 1024 * 1024,
        "allow_erase_flash": False,
        "allowed_origins": ["http://localhost:3000", "http://127.0.0.1:3000"],
    }
    if CONFIG_PATH.exists():
        loaded = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        defaults.update(loaded)
    # Enforce localhost-only binding regardless of config tampering
    defaults["host"] = "127.0.0.1"
    return defaults


def classify_usb_adapter(vid: Optional[int], pid: Optional[int], description: str = "") -> str:
    if vid is not None and pid is not None and (vid, pid) in USB_ADAPTER_MAP:
        return USB_ADAPTER_MAP[(vid, pid)]
    desc = (description or "").lower()
    if "cp210" in desc:
        return "Silicon Labs CP210x USB-to-UART"
    if "ch340" in desc or "ch341" in desc:
        return "WCH CH340/CH341 USB-to-Serial"
    if "ch9102" in desc:
        return "WCH CH9102 USB-to-Serial"
    if "ftdi" in desc or "ft232" in desc:
        return "FTDI USB-to-UART"
    return description or "Unknown USB-UART Adapter"


def normalize_chip_target(chip_model: str) -> Optional[str]:
    lower = chip_model.lower()
    for token, target in [
        ("esp32-s3", "esp32s3"),
        ("esp32s3", "esp32s3"),
        ("esp32-s2", "esp32s2"),
        ("esp32s2", "esp32s2"),
        ("esp32-c3", "esp32c3"),
        ("esp32c3", "esp32c3"),
        ("esp32-c2", "esp32c2"),
        ("esp8684", "esp32c2"),
        ("esp32-c6", "esp32c6"),
        ("esp32-h2", "esp32h2"),
        ("esp8266", "esp8266"),
        ("esp32", "esp32"),
    ]:
        if token in lower:
            return target
    return None


def parse_esptool_chip_info(raw_output: str) -> dict[str, Any]:
    chip_match = re.search(r"Chip is\s+([^\r\n]+)", raw_output)
    mac_match = re.search(r"MAC:\s*([0-9a-fA-F:]{17})", raw_output)
    rev_match = re.search(r"\(revision\s+([^)]+)\)", raw_output, re.IGNORECASE)
    flash_id_match = re.search(r"Device:\s*([0-9a-fA-F]+)", raw_output)
    flash_size_match = re.search(r"Detected flash size:\s*([^\r\n]+)", raw_output, re.IGNORECASE)

    chip_model = chip_match.group(1).strip() if chip_match else None
    chip_target = normalize_chip_target(chip_model) if chip_model else None
    chip_family = "ESP8266" if chip_target == "esp8266" else ("ESP32" if chip_target else None)

    return {
        "chip_family": chip_family,
        "chip_target": chip_target,
        "chip_model": chip_model,
        "revision": rev_match.group(1).strip() if rev_match else None,
        "mac_address": mac_match.group(1).lower() if mac_match else None,
        "flash_id": flash_id_match.group(1).lower() if flash_id_match else None,
        "flash_size": flash_size_match.group(1).strip() if flash_size_match else None,
        "inferred_dev_board": None,  # Never claim dev-board model solely from silicon ID
        "dev_board_note": "Development board model cannot be confirmed solely from chip ID. Verify PCB silkscreen.",
        "raw_output": raw_output,
    }


def validate_flash_request(
    payload: dict[str, Any],
    max_firmware_bytes: int,
    allow_erase_flash: bool,
) -> tuple[bool, Optional[str], Optional[bytes]]:
    port = str(payload.get("port", "")).strip()
    if not VALID_PORT_RE.match(port):
        return False, f"Invalid serial port format: {port}", None

    chip = str(payload.get("chip_target", "")).strip().lower()
    if chip not in ALLOWED_CHIPS:
        return False, f"Unsupported chip target: {chip}", None

    detected_chip = str(payload.get("detected_chip_target", "")).strip().lower()
    if detected_chip and detected_chip != chip:
        return (
            False,
            f"Target mismatch: firmware targets '{chip}' but detected chip is '{detected_chip}'.",
            None,
        )

    filename = str(payload.get("filename", "")).strip().lower()
    if filename.endswith(".zip"):
        return False, "Source ZIP bundles cannot be flashed. Provide a compiled .bin firmware image.", None
    if not filename.endswith(".bin"):
        return False, "Only compiled .bin firmware images are permitted.", None

    offset = str(payload.get("flash_offset", "")).strip()
    if not VALID_OFFSET_RE.match(offset):
        return False, "Explicit valid hex flash_offset is required (e.g., 0x0 or 0x1000). Offsets are never invented.", None

    baud = int(payload.get("baud", 115200))
    if baud not in ALLOWED_BAUDS:
        return False, f"Unsupported baud rate: {baud}", None

    if not payload.get("user_confirmed"):
        return False, "Explicit user confirmation (user_confirmed: true) is required before flashing.", None

    if payload.get("erase_flash") and not (allow_erase_flash and payload.get("confirm_erase_flash")):
        return False, "Full flash erase is disabled unless explicitly enabled in agent_config.json and confirmed.", None

    b64_data = payload.get("firmware_base64", "")
    if not isinstance(b64_data, str) or not b64_data:
        return False, "Missing firmware_base64 payload.", None

    try:
        raw_bytes = base64.b64decode(b64_data, validate=True)
    except Exception:
        return False, "Invalid base64 firmware payload.", None

    if len(raw_bytes) == 0:
        return False, "Firmware binary is empty.", None
    if len(raw_bytes) > max_firmware_bytes:
        return False, f"Firmware binary exceeds max allowed size ({max_firmware_bytes} bytes).", None

    expected_sha = str(payload.get("expected_sha256", "")).strip().lower()
    actual_sha = hashlib.sha256(raw_bytes).hexdigest().lower()
    if expected_sha:
        if not VALID_SHA256_RE.match(expected_sha):
            return False, "expected_sha256 must be a valid 64-character hex SHA-256 digest.", None
        if not hmac.compare_digest(actual_sha, expected_sha):
            return False, f"SHA-256 mismatch: expected {expected_sha}, got {actual_sha}.", None

    # Optional flash size check (e.g. "4MB", "16MB")
    detected_flash = str(payload.get("detected_flash_size", "")).strip().upper()
    size_match = re.match(r"^(\d+)\s*MB$", detected_flash)
    if size_match:
        flash_bytes = int(size_match.group(1)) * 1024 * 1024
        offset_int = int(offset, 16)
        if offset_int + len(raw_bytes) > flash_bytes:
            return False, f"Firmware ({len(raw_bytes)} B at {offset}) exceeds detected flash size ({detected_flash}).", None

    return True, None, raw_bytes


def build_esptool_flash_command(
    python_exe: str,
    port: str,
    chip_target: str,
    baud: int,
    flash_offset: str,
    bin_path: str,
    verify: bool = True,
) -> list[str]:
    if not VALID_PORT_RE.match(port):
        raise ValueError(f"Invalid port: {port}")
    if chip_target not in ALLOWED_CHIPS:
        raise ValueError(f"Unsupported chip target: {chip_target}")
    if baud not in ALLOWED_BAUDS:
        raise ValueError(f"Unsupported baud: {baud}")
    if not VALID_OFFSET_RE.match(flash_offset):
        raise ValueError(f"Invalid offset: {flash_offset}")

    cmd = [
        python_exe,
        "-m",
        "esptool",
        "--chip",
        chip_target,
        "--port",
        port,
        "--baud",
        str(baud),
        "write_flash",
        "--flash_size",
        "detect",
    ]
    if verify:
        cmd.append("--verify")
    cmd.extend([flash_offset, bin_path])
    return cmd


class SerialMonitorManager:
    def __init__(self, max_lines: int = 500) -> None:
        self._lock = threading.Lock()
        self._serial: Any = None
        self._thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._buffer: collections.deque[dict[str, str]] = collections.deque(maxlen=max_lines)
        self._connected = False
        self._port: Optional[str] = None
        self._baud: Optional[int] = None
        self._error: Optional[str] = None
        self._seq = 0

    def open(self, port: str, baud: int) -> None:
        if not VALID_PORT_RE.match(port):
            raise ValueError(f"Invalid port: {port}")
        if baud not in ALLOWED_BAUDS:
            raise ValueError(f"Unsupported baud rate: {baud}")
        self.close()
        import serial  # type: ignore

        ser = serial.Serial(port=port, baudrate=baud, timeout=0.2)
        with self._lock:
            self._serial = ser
            self._port = port
            self._baud = baud
            self._connected = True
            self._error = None
            self._stop_event.clear()
        self._thread = threading.Thread(target=self._reader_loop, daemon=True)
        self._thread.start()

    def _reader_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                ser = self._serial
                if ser is None:
                    break
                raw = ser.readline()
                if raw:
                    text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
                    ts = datetime.datetime.now(datetime.timezone.utc).isoformat()
                    with self._lock:
                        self._seq += 1
                        self._buffer.append({"seq": str(self._seq), "ts": ts, "text": text})
            except Exception as exc:
                with self._lock:
                    self._error = f"Serial disconnected: {exc}"
                    self._connected = False
                break
            time.sleep(0.01)

    def read(self, since_seq: int = 0) -> dict[str, Any]:
        with self._lock:
            lines = [row for row in self._buffer if int(row["seq"]) > since_seq]
            return {
                "connected": self._connected,
                "port": self._port,
                "baud": self._baud,
                "error": self._error,
                "seq": self._seq,
                "lines": lines,
            }

    def write(self, data: str) -> None:
        with self._lock:
            if not self._connected or self._serial is None:
                raise RuntimeError("Serial port is not connected.")
            self._serial.write(data.encode("utf-8"))

    def close(self) -> None:
        self._stop_event.set()
        with self._lock:
            ser = self._serial
            self._serial = None
            self._connected = False
        if ser is not None:
            try:
                ser.close()
            except Exception:
                pass


class FlashJobManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen[str]] = None
        self._state: dict[str, Any] = {
            "status": "idle",
            "progress": 0,
            "logs": [],
            "error": None,
            "verified": False,
        }

    def status(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._state)

    def cancel(self) -> bool:
        with self._lock:
            if self._proc and self._proc.poll() is None:
                self._proc.terminate()
                self._state["status"] = "cancelled"
                self._state["error"] = "Flashing cancelled by user."
                return True
            return False

    def start(self, cmd: list[str], tmp_path: str) -> None:
        with self._lock:
            if self._state["status"] == "flashing":
                raise RuntimeError("Another flash job is already running.")
            self._state = {
                "status": "flashing",
                "progress": 5,
                "logs": [f"Running: {' '.join(cmd)}"],
                "error": None,
                "verified": False,
            }

        def runner() -> None:
            try:
                proc = subprocess.Popen(
                    cmd,
                    shell=False,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                )
                with self._lock:
                    self._proc = proc

                assert proc.stdout is not None
                for line in proc.stdout:
                    clean = line.rstrip("\r\n")
                    pct_match = re.search(r"\((\d{1,3})\s*%\)", clean)
                    with self._lock:
                        self._state["logs"].append(clean)
                        if len(self._state["logs"]) > 200:
                            self._state["logs"] = self._state["logs"][-200:]
                        if pct_match:
                            self._state["progress"] = min(98, int(pct_match.group(1)))

                rc = proc.wait()
                with self._lock:
                    if self._state["status"] == "cancelled":
                        return
                    if rc == 0:
                        joined = "\n".join(self._state["logs"])
                        self._state["status"] = "success"
                        self._state["progress"] = 100
                        self._state["verified"] = "Hash of data verified" in joined
                    else:
                        self._state["status"] = "failed"
                        self._state["error"] = f"esptool exited with code {rc}"
            except Exception as exc:
                with self._lock:
                    self._state["status"] = "failed"
                    self._state["error"] = str(exc)
            finally:
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

        threading.Thread(target=runner, daemon=True).start()


def safe_resolve_under(base_dir: Path, rel_path: str) -> Path:
    resolved_base = base_dir.resolve()
    cleaned = rel_path.replace("\\", "/").lstrip("/")
    candidate = (resolved_base / cleaned).resolve()
    if candidate != resolved_base and resolved_base not in candidate.parents:
        raise ValueError(f"Path escapes allowed directory: {rel_path}")
    return candidate


def compute_file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().lower()


class LocalBuildManager:
    """Runs real PlatformIO CLI builds in the background without blocking HTTP/UI."""

    def __init__(self, db: LocalDatabase, builds_root: Path) -> None:
        self._db = db
        self._builds_root = builds_root.resolve()
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen[str]] = None
        self._state: dict[str, Any] = {
            "status": "idle",
            "build_record_id": None,
            "env_name": None,
            "logs": [],
            "error": None,
            "binary_path": None,
            "sha256": None,
            "size_bytes": None,
        }

    def status(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._state)

    def cancel(self) -> bool:
        with self._lock:
            if self._proc and self._proc.poll() is None:
                self._proc.terminate()
                self._state["status"] = "cancelled"
                self._state["error"] = "Build cancelled by user."
                return True
            return False

    def start(
        self,
        project_dir_rel: str,
        env_name: str,
        chip_target: str,
        board_profile_id: Optional[str] = None,
        firmware_version: str = "0.1.0",
        project_id: Optional[str] = None,
    ) -> dict[str, Any]:
        if not VALID_ENV_NAME_RE.match(env_name):
            raise ValueError(f"Invalid PlatformIO environment name: {env_name}")
        target_dir = safe_resolve_under(self._builds_root, project_dir_rel)
        if not target_dir.is_dir():
            raise ValueError(f"Build directory does not exist inside data/builds: {project_dir_rel}")
        pio_ini = target_dir / "platformio.ini"
        if not pio_ini.is_file():
            raise ValueError("platformio.ini not found inside the specified build directory.")

        pio_exe = shutil.which("pio") or shutil.which("platformio")
        if not pio_exe:
            raise RuntimeError(
                "PlatformIO CLI is not installed or not in PATH. Run install_local.bat or check_environment.bat."
            )

        record = self._db.save_build(
            {
                "project_id": project_id,
                "chip_target": chip_target,
                "board_profile_id": board_profile_id,
                "firmware_version": firmware_version,
                "status": "compiling",
                "env_name": env_name,
                "project_dir": project_dir_rel,
            }
        )
        build_record_id = record["id"]

        with self._lock:
            if self._state["status"] == "compiling":
                raise RuntimeError("Another local firmware build is already running.")
            self._state = {
                "status": "compiling",
                "build_record_id": build_record_id,
                "env_name": env_name,
                "logs": [f"Starting real build: {pio_exe} run -d {target_dir.name} -e {env_name}"],
                "error": None,
                "binary_path": None,
                "sha256": None,
                "size_bytes": None,
            }

        cmd = [pio_exe, "run", "-d", str(target_dir), "-e", env_name]

        def runner() -> None:
            try:
                proc = subprocess.Popen(
                    cmd,
                    shell=False,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                )
                with self._lock:
                    self._proc = proc
                assert proc.stdout is not None
                for line in proc.stdout:
                    clean = line.rstrip("\r\n")
                    self._db.append_build_log(build_record_id, clean, "stdout")
                    with self._lock:
                        self._state["logs"].append(clean)
                        if len(self._state["logs"]) > 300:
                            self._state["logs"] = self._state["logs"][-300:]
                rc = proc.wait()
                with self._lock:
                    if self._state["status"] == "cancelled":
                        self._db.save_build({**record, "status": "cancelled"})
                        return
                if rc == 0:
                    bin_file = target_dir / ".pio" / "build" / env_name / "firmware.bin"
                    if bin_file.is_file():
                        sha = compute_file_sha256(bin_file)
                        size = bin_file.stat().st_size
                        rel_bin = str(bin_file.resolve().relative_to(WORKSPACE_ROOT))
                        self._db.save_build(
                            {
                                **record,
                                "status": "compiled",
                                "binary_path": rel_bin,
                                "sha256": sha,
                                "size_bytes": size,
                            }
                        )
                        with self._lock:
                            self._state["status"] = "compiled"
                            self._state["binary_path"] = rel_bin
                            self._state["sha256"] = sha
                            self._state["size_bytes"] = size
                    else:
                        err = "PlatformIO returned 0 but firmware.bin was not found."
                        self._db.save_build({**record, "status": "failed", "error": err})
                        with self._lock:
                            self._state["status"] = "failed"
                            self._state["error"] = err
                else:
                    err = f"PlatformIO exited with code {rc}"
                    self._db.save_build({**record, "status": "failed", "error": err})
                    with self._lock:
                        self._state["status"] = "failed"
                        self._state["error"] = err
            except Exception as exc:
                self._db.save_build({**record, "status": "failed", "error": str(exc)})
                with self._lock:
                    self._state["status"] = "failed"
                    self._state["error"] = str(exc)

        threading.Thread(target=runner, daemon=True).start()
        return {"build_record_id": build_record_id, "status": "compiling"}


def make_handler(
    config: dict[str, Any],
    token: str,
    serial_mgr: SerialMonitorManager,
    flash_mgr: FlashJobManager,
    db: Optional[LocalDatabase] = None,
    build_mgr: Optional[LocalBuildManager] = None,
):
    allowed_origins = set(config["allowed_origins"])
    local_db = db if db is not None else LocalDatabase.from_base_dir(WORKSPACE_ROOT, DEFAULT_DB_REL_PATH)
    local_build_mgr = build_mgr if build_mgr is not None else LocalBuildManager(local_db, BUILDS_ROOT)

    class AgentHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return  # Keep console clean and lightweight

        def _is_origin_allowed(self) -> bool:
            origin = self.headers.get("Origin", "")
            if not origin:
                return True  # Local CLI / same-origin request without Origin header
            return origin in allowed_origins

        def _send_cors(self) -> None:
            origin = self.headers.get("Origin", "")
            if origin in allowed_origins:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")

        def _send_json(self, code: int, body: dict[str, Any]) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(code)
            self._send_cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _check_auth(self) -> bool:
            auth = self.headers.get("Authorization", "")
            if not auth.startswith("Bearer "):
                self._send_json(401, {"error": "Missing Bearer token."})
                return False
            supplied = auth[7:].strip()
            if not hmac.compare_digest(supplied, token):
                self._send_json(401, {"error": "Invalid session token."})
                return False
            return True

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0"))
            max_body = int(config["max_firmware_bytes"]) * 2
            if length > max_body:
                raise ValueError("Request body too large.")
            return json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}

        def do_OPTIONS(self) -> None:
            if not self._is_origin_allowed():
                self._send_json(403, {"error": "Origin not allowed."})
                return
            self.send_response(204)
            self._send_cors()
            self.end_headers()

        def do_GET(self) -> None:
            if not self._is_origin_allowed():
                self._send_json(403, {"error": "Origin not allowed."})
                return
            parsed = urlparse(self.path)
            if parsed.path == "/api/health":
                pyserial_ok = True
                try:
                    import serial  # type: ignore  # noqa: F401
                except ImportError:
                    pyserial_ok = False
                esptool_ok = True
                try:
                    import esptool  # type: ignore  # noqa: F401
                except ImportError:
                    esptool_ok = False
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "agent_version": AGENT_VERSION,
                        "host": config["host"],
                        "port": config["port"],
                        "python_version": sys.version.split()[0],
                        "pyserial_available": pyserial_ok,
                        "esptool_available": esptool_ok,
                        "platformio_available": (shutil.which("pio") or shutil.which("platformio")) is not None,
                        "sqlite_available": True,
                        "mode": "local_offline",
                    },
                )
                return

            if parsed.path == "/api/db/health":
                if not self._check_auth():
                    return
                self._send_json(200, local_db.health())
                return

            if not parsed.path.startswith("/api/"):
                self._serve_static(parsed.path)
                return

            if not self._check_auth():
                return

            if parsed.path == "/api/ports":
                try:
                    from serial.tools import list_ports  # type: ignore

                    ports = []
                    for p in list_ports.comports():
                        ports.append(
                            {
                                "port": p.device,
                                "vid": f"0x{p.vid:04X}" if p.vid is not None else None,
                                "pid": f"0x{p.pid:04X}" if p.pid is not None else None,
                                "adapter_name": classify_usb_adapter(p.vid, p.pid, p.description or ""),
                                "description": p.description or "",
                                "note": "MCU model is NOT confirmed from USB VID/PID alone. Run Identify Chip.",
                            }
                        )
                    self._send_json(200, {"ports": ports})
                except ImportError:
                    self._send_json(503, {"error": "pyserial is not installed."})
                return

            if parsed.path == "/api/flash/status":
                self._send_json(200, flash_mgr.status())
                return

            if parsed.path == "/api/serial/read":
                qs = parse_qs(parsed.query)
                since = int(qs.get("since", ["0"])[0])
                self._send_json(200, serial_mgr.read(since))
                return

            if parsed.path == "/api/projects":
                self._send_json(200, {"projects": local_db.list_projects()})
                return

            if parsed.path.startswith("/api/projects/"):
                pid = unquote(parsed.path[len("/api/projects/"):]).strip()
                if not VALID_ID_RE.match(pid):
                    self._send_json(400, {"error": "Invalid project ID."})
                    return
                proj = local_db.get_project(pid)
                if not proj:
                    self._send_json(404, {"error": "Project not found."})
                    return
                self._send_json(200, {"project": proj})
                return

            if parsed.path.startswith("/api/records/"):
                col = unquote(parsed.path[len("/api/records/"):]).strip()
                try:
                    qs = parse_qs(parsed.query)
                    lim = int(qs.get("limit", ["200"])[0])
                    self._send_json(200, {"records": local_db.list_records(col, lim)})
                except ValueError as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/devices":
                self._send_json(200, {"devices": local_db.list_devices()})
                return

            if parsed.path == "/api/builds":
                self._send_json(200, {"builds": local_db.list_builds()})
                return

            if parsed.path.startswith("/api/builds/") and parsed.path.endswith("/logs"):
                bid = unquote(parsed.path[len("/api/builds/"):-len("/logs")]).strip()
                if not VALID_ID_RE.match(bid):
                    self._send_json(400, {"error": "Invalid build record ID."})
                    return
                self._send_json(200, {"logs": local_db.get_build_logs(bid)})
                return

            if parsed.path == "/api/build/status":
                self._send_json(200, local_build_mgr.status())
                return

            if parsed.path == "/api/settings":
                self._send_json(200, {"settings": local_db.get_settings()})
                return

            if parsed.path == "/api/export/bundle":
                self._send_json(200, local_db.export_snapshot())
                return

            self._send_json(404, {"error": "Not found."})

        def _serve_static(self, req_path: str) -> None:
            if not DIST_DIR.is_dir():
                self._send_json(404, {"error": "Frontend dist build not found. Run npm run build first."})
                return
            rel = req_path.lstrip("/") or "index.html"
            if any(part.startswith(".") for part in Path(rel).parts):
                self._send_json(403, {"error": "Forbidden."})
                return
            try:
                target = safe_resolve_under(DIST_DIR, rel)
            except ValueError:
                self._send_json(403, {"error": "Forbidden."})
                return
            if not target.is_file():
                target = DIST_DIR / "index.html"
            if not target.is_file():
                self._send_json(404, {"error": "Static file not found."})
                return
            mime, _ = mimetypes.guess_type(str(target))
            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mime or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_PUT(self) -> None:
            if not self._is_origin_allowed():
                self._send_json(403, {"error": "Origin not allowed."})
                return
            if not self._check_auth():
                return
            parsed = urlparse(self.path)
            try:
                body = self._read_json()
            except Exception as exc:
                self._send_json(400, {"error": f"Invalid JSON payload: {exc}"})
                return
            if parsed.path.startswith("/api/records/"):
                parts = [unquote(p) for p in parsed.path[len("/api/records/"):].split("/") if p]
                if len(parts) != 2 or not VALID_ID_RE.match(parts[1]):
                    self._send_json(400, {"error": "Expected /api/records/<collection>/<id>."})
                    return
                try:
                    rec = local_db.upsert_record(parts[0], body, parts[1])
                    self._send_json(200, {"record": rec})
                except ValueError as exc:
                    self._send_json(400, {"error": str(exc)})
                return
            if parsed.path.startswith("/api/devices/"):
                did = unquote(parsed.path[len("/api/devices/"):]).strip()
                if not VALID_ID_RE.match(did):
                    self._send_json(400, {"error": "Invalid device ID."})
                    return
                rec = local_db.upsert_device(body, did)
                self._send_json(200, {"device": rec})
                return
            self._send_json(404, {"error": "Not found."})

        def do_DELETE(self) -> None:
            if not self._is_origin_allowed():
                self._send_json(403, {"error": "Origin not allowed."})
                return
            if not self._check_auth():
                return
            parsed = urlparse(self.path)
            if parsed.path.startswith("/api/projects/"):
                pid = unquote(parsed.path[len("/api/projects/"):]).strip()
                if not VALID_ID_RE.match(pid):
                    self._send_json(400, {"error": "Invalid project ID."})
                    return
                deleted = local_db.delete_project(pid)
                self._send_json(200 if deleted else 404, {"deleted": deleted})
                return
            if parsed.path.startswith("/api/records/"):
                parts = [unquote(p) for p in parsed.path[len("/api/records/"):].split("/") if p]
                if len(parts) != 2 or not VALID_ID_RE.match(parts[1]):
                    self._send_json(400, {"error": "Expected /api/records/<collection>/<id>."})
                    return
                try:
                    deleted = local_db.delete_record(parts[0], parts[1])
                    self._send_json(200 if deleted else 404, {"deleted": deleted})
                except ValueError as exc:
                    self._send_json(400, {"error": str(exc)})
                return
            if parsed.path.startswith("/api/devices/"):
                did = unquote(parsed.path[len("/api/devices/"):]).strip()
                if not VALID_ID_RE.match(did):
                    self._send_json(400, {"error": "Invalid device ID."})
                    return
                deleted = local_db.delete_device(did)
                self._send_json(200 if deleted else 404, {"deleted": deleted})
                return
            self._send_json(404, {"error": "Not found."})

        def do_POST(self) -> None:
            if not self._is_origin_allowed():
                self._send_json(403, {"error": "Origin not allowed."})
                return
            if not self._check_auth():
                return

            parsed = urlparse(self.path)
            try:
                body = self._read_json()
            except Exception as exc:
                self._send_json(400, {"error": f"Invalid JSON payload: {exc}"})
                return

            if parsed.path == "/api/identify":
                port = str(body.get("port", "")).strip()
                if not VALID_PORT_RE.match(port):
                    self._send_json(400, {"error": f"Invalid serial port: {port}"})
                    return
                serial_mgr.close()
                try:
                    proc = subprocess.run(
                        [sys.executable, "-m", "esptool", "--chip", "auto", "--port", port, "flash_id"],
                        shell=False,
                        capture_output=True,
                        text=True,
                        timeout=25,
                    )
                    combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
                    if proc.returncode != 0:
                        self._send_json(500, {"error": "Chip identification failed.", "logs": combined})
                        return
                    self._send_json(200, parse_esptool_chip_info(combined))
                except Exception as exc:
                    self._send_json(500, {"error": str(exc)})
                return

            if parsed.path == "/api/flash":
                ok, err, raw_bytes = validate_flash_request(
                    body,
                    int(config["max_firmware_bytes"]),
                    bool(config["allow_erase_flash"]),
                )
                if not ok or raw_bytes is None:
                    self._send_json(400, {"error": err or "Invalid flash request."})
                    return
                serial_mgr.close()
                fd, tmp_path = tempfile.mkstemp(prefix="seb_fw_", suffix=".bin")
                try:
                    with os.fdopen(fd, "wb") as f:
                        f.write(raw_bytes)
                    cmd = build_esptool_flash_command(
                        sys.executable,
                        str(body["port"]).strip(),
                        str(body["chip_target"]).strip().lower(),
                        int(body.get("baud", config["default_baud"])),
                        str(body["flash_offset"]).strip(),
                        tmp_path,
                        verify=True,
                    )
                    flash_mgr.start(cmd, tmp_path)
                    self._send_json(202, {"status": "flashing", "sha256": hashlib.sha256(raw_bytes).hexdigest()})
                except Exception as exc:
                    try:
                        os.remove(tmp_path)
                    except OSError:
                        pass
                    self._send_json(500, {"error": str(exc)})
                return

            if parsed.path == "/api/flash/cancel":
                cancelled = flash_mgr.cancel()
                self._send_json(200, {"cancelled": cancelled})
                return

            if parsed.path == "/api/verify":
                ok, err, raw_bytes = validate_flash_request(
                    body,
                    int(config["max_firmware_bytes"]),
                    False,
                )
                if not ok or raw_bytes is None:
                    self._send_json(400, {"error": err or "Invalid verify request."})
                    return
                serial_mgr.close()
                fd, tmp_path = tempfile.mkstemp(prefix="seb_ver_", suffix=".bin")
                try:
                    with os.fdopen(fd, "wb") as f:
                        f.write(raw_bytes)
                    proc = subprocess.run(
                        [
                            sys.executable,
                            "-m",
                            "esptool",
                            "--chip",
                            str(body["chip_target"]).strip().lower(),
                            "--port",
                            str(body["port"]).strip(),
                            "verify_flash",
                            str(body["flash_offset"]).strip(),
                            tmp_path,
                        ],
                        shell=False,
                        capture_output=True,
                        text=True,
                        timeout=60,
                    )
                    combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
                    verified = proc.returncode == 0 and "verify OK" in combined
                    self._send_json(200 if verified else 500, {"verified": verified, "logs": combined})
                except Exception as exc:
                    self._send_json(500, {"error": str(exc)})
                finally:
                    try:
                        os.remove(tmp_path)
                    except OSError:
                        pass
                return

            if parsed.path == "/api/serial/open":
                try:
                    serial_mgr.open(str(body.get("port", "")).strip(), int(body.get("baud", config["default_baud"])))
                    self._send_json(200, {"connected": True})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/serial/write":
                try:
                    serial_mgr.write(str(body.get("data", "")))
                    self._send_json(200, {"ok": True})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/serial/close":
                serial_mgr.close()
                self._send_json(200, {"connected": False})
                return

            if parsed.path == "/api/projects":
                try:
                    proj = local_db.upsert_project(body)
                    self._send_json(201, {"project": proj})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path.startswith("/api/records/"):
                col = unquote(parsed.path[len("/api/records/"):]).strip()
                try:
                    rec = local_db.upsert_record(col, body)
                    self._send_json(201, {"record": rec})
                except ValueError as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/devices":
                try:
                    dev = local_db.upsert_device(body)
                    self._send_json(201, {"device": dev})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/builds":
                try:
                    bld = local_db.save_build(body)
                    self._send_json(201, {"build": bld})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/build/start":
                try:
                    res = local_build_mgr.start(
                        project_dir_rel=str(body.get("project_dir", "")).strip(),
                        env_name=str(body.get("env_name", "")).strip(),
                        chip_target=str(body.get("chip_target", "")).strip(),
                        board_profile_id=str(body.get("board_profile_id", "")).strip() or None,
                        firmware_version=str(body.get("firmware_version", "0.1.0")).strip(),
                        project_id=str(body.get("project_id", "")).strip() or None,
                    )
                    self._send_json(202, res)
                except RuntimeError as exc:
                    self._send_json(503, {"error": str(exc)})
                except ValueError as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if parsed.path == "/api/build/cancel":
                self._send_json(200, {"cancelled": local_build_mgr.cancel()})
                return

            if parsed.path == "/api/settings":
                try:
                    key = str(body.get("key", "")).strip()
                    local_db.set_setting(key, body.get("value"))
                    self._send_json(200, {"ok": True, "key": key})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            self._send_json(404, {"error": "Not found."})

    return AgentHandler


def main() -> None:
    config = load_config()
    BUILDS_ROOT.mkdir(parents=True, exist_ok=True)
    db = LocalDatabase.from_base_dir(WORKSPACE_ROOT, DEFAULT_DB_REL_PATH)
    build_mgr = LocalBuildManager(db, BUILDS_ROOT)
    token = secrets.token_urlsafe(24)
    token_file = BASE_DIR / ".agent_token"
    token_file.write_text(token, encoding="utf-8")
    pid_file = BASE_DIR / ".agent.pid"
    pid_file.write_text(str(os.getpid()), encoding="utf-8")
    serial_mgr = SerialMonitorManager()
    flash_mgr = FlashJobManager()
    server = ThreadingHTTPServer(
        (config["host"], int(config["port"])),
        make_handler(config, token, serial_mgr, flash_mgr, db=db, build_mgr=build_mgr),
    )
    print(f"Smart Electric Local Device Agent v{AGENT_VERSION} (Local-First SQLite Mode)")
    print(f"SQLite Database: {db.db_path}")
    print(f"Listening on: http://{config['host']}:{config['port']} (localhost only)")
    print(f"Session Token (paste into app): {token}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Local Device Agent...")
        serial_mgr.close()
        build_mgr.cancel()
        server.server_close()
    finally:
        try:
            pid_file.unlink(missing_ok=True)
        except OSError:
            pass


if __name__ == "__main__":
    main()
