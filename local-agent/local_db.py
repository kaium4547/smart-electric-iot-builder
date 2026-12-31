"""
Smart Electric IoT Builder — Local SQLite Database Layer (Phase 5)

Security & design guarantees:
- Uses Python standard library sqlite3 only (lightweight for 4GB RAM Windows 10).
- All SQL queries are strictly parameterized (? placeholders).
- Table/collection names are strictly validated against an explicit allowlist.
- Database file path is confined to the intended base directory.
- Firmware binaries and ZIP bundles are NEVER stored as SQLite BLOBs —
  only metadata, SHA-256 digests, and local filesystem paths.
- Schema uses versioned migrations applied automatically on startup.
"""

from __future__ import annotations

import datetime
import json
from pathlib import Path
import sqlite3
import threading
import uuid
from typing import Any, Optional

SCHEMA_VERSION = 1

# Explicit allowlist for generic workspace collections persisted in SQLite.
COLLECTION_TABLES: dict[str, str] = {
    "homes": "homes",
    "rooms": "rooms",
    "schedules": "schedules",
    "automation_scenes": "automation_scenes",
    "device_commands": "device_commands",
    "firmware_library": "firmware_library",
    "device_models": "device_models",
    "hardware_configurations": "hardware_configurations",
    "components": "components",
    "bom_items": "bom_items",
    "product_channels": "product_channels",
    "pin_assignments": "pin_assignments",
    "mcu_profiles": "mcu_profiles",
    "board_profiles": "board_profiles",
    "device_configs": "device_configs",
}

CORE_TABLES: list[str] = [
    "projects",
    "mcu_profiles",
    "board_profiles",
    "hardware_configurations",
    "product_channels",
    "pin_assignments",
    "components",
    "bom_items",
    "firmware_builds",
    "connected_devices",
    "device_configs",
    "application_settings",
    "build_logs",
    # Preserved local workspace tables (migrated from Firestore concepts)
    "homes",
    "rooms",
    "schedules",
    "automation_scenes",
    "device_commands",
    "firmware_library",
    "device_models",
]


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


def _safe_db_path(base_dir: Path, relative_or_name: str) -> Path:
    resolved_base = base_dir.resolve()
    candidate = (resolved_base / relative_or_name).resolve()
    if candidate != resolved_base and resolved_base not in candidate.parents:
        raise ValueError(f"Database path escapes allowed directory: {relative_or_name}")
    return candidate


MIGRATION_V1_SQL: list[str] = [
    """
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        board_profile_id TEXT,
        mcu_target TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        is_provisional INTEGER NOT NULL DEFAULT 1,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS mcu_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        family_group TEXT NOT NULL,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS board_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mcu_target TEXT NOT NULL,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS hardware_configurations (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        name TEXT NOT NULL,
        board_profile_id TEXT,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS product_channels (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        product_type TEXT NOT NULL,
        channel_index INTEGER NOT NULL DEFAULT 0,
        label TEXT NOT NULL DEFAULT '',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS pin_assignments (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        gpio INTEGER NOT NULL,
        component_name TEXT NOT NULL,
        direction TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'provisional',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS components (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS bom_items (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        part_name TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS firmware_builds (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        build_id TEXT,
        chip_target TEXT NOT NULL,
        board_profile_id TEXT,
        firmware_version TEXT NOT NULL DEFAULT '0.1.0',
        status TEXT NOT NULL DEFAULT 'generated',
        sha256 TEXT,
        binary_path TEXT,
        zip_path TEXT,
        size_bytes INTEGER,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS build_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        build_record_id TEXT NOT NULL,
        stream TEXT NOT NULL DEFAULT 'stdout',
        line_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (build_record_id) REFERENCES firmware_builds(id) ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS connected_devices (
        id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        mcu_model TEXT NOT NULL DEFAULT '',
        board_profile_id TEXT,
        firmware_version TEXT NOT NULL DEFAULT '',
        channel_count INTEGER NOT NULL DEFAULT 0,
        connection_status TEXT NOT NULL DEFAULT 'offline',
        local_ip TEXT,
        mdns_hostname TEXT,
        last_seen_at TEXT,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS device_configs (
        id TEXT PRIMARY KEY,
        device_id TEXT,
        config_key TEXT NOT NULL DEFAULT 'default',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS application_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS homes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS automation_scenes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS device_commands (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS firmware_library (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS device_models (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
]


PROVISIONAL_ESP32S3_PROJECT_ID = "esp32s3-xl1509-4ch-provisional"


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    """Seed the user's provisional ESP32-S3 N16R8 XL1509 prototype once."""
    existing = conn.execute(
        "SELECT id FROM projects WHERE id = ?",
        (PROVISIONAL_ESP32S3_PROJECT_ID,),
    ).fetchone()
    if existing:
        return

    now = utc_now_iso()
    project_data = {
        "powerSource": "XL1509 regulated 5V output",
        "ground": "Common GND",
        "relayChannels": 4,
        "physicalButtons": 4,
        "statusLed": 1,
        "relayLogic": "active_low_preferred",
        "provisionalWarning": (
            "Proposed schematic only — NOT a verified final pinout. "
            "GPIO0 and GPIO3 have boot/strapping concerns; GPIO8 is not assumed to be the onboard LED."
        ),
        "schematicReference": "EasyEDA manual / CSV-JSON reference",
    }
    conn.execute(
        """
        INSERT INTO projects (
            id, name, description, board_profile_id, mcu_target,
            status, is_provisional, data_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            PROVISIONAL_ESP32S3_PROJECT_ID,
            "ESP32-S3 N16R8 4-Relay XL1509 Prototype",
            "Provisional 4-relay, 4-button, 1-LED schematic powered by XL1509 5V regulator.",
            "esp32-s3-n16r8-board",
            "esp32s3",
            "provisional",
            1,
            json.dumps(project_data),
            now,
            now,
        ),
    )

    proposed_pins = [
        ("pin-s3-0", 0, "Relay IN1", "output", "warning_strapping", {"notes": "BOOT strapping pin — review before flashing"}),
        ("pin-s3-1", 1, "Relay IN2", "output", "provisional", {"notes": "General I/O / ADC1_CH0"}),
        ("pin-s3-2", 2, "Relay IN3", "output", "provisional", {"notes": "General I/O / ADC1_CH1"}),
        ("pin-s3-3", 3, "Relay IN4", "output", "warning_strapping", {"notes": "JTAG strapping pin — review before flashing"}),
        ("pin-s3-4", 4, "Button 1 to GND", "input_pullup", "provisional", {"pullMode": "INPUT_PULLUP"}),
        ("pin-s3-5", 5, "Button 2 to GND", "input_pullup", "provisional", {"pullMode": "INPUT_PULLUP"}),
        ("pin-s3-6", 6, "Button 3 to GND", "input_pullup", "provisional", {"pullMode": "INPUT_PULLUP"}),
        ("pin-s3-7", 7, "Button 4 to GND", "input_pullup", "provisional", {"pullMode": "INPUT_PULLUP"}),
        ("pin-s3-8", 8, "Status LED (220Ω → LED → GND)", "output", "provisional", {"resistorOhms": 220, "note": "External LED; do not assume onboard LED"}),
    ]
    for pid, gpio, comp, direction, status, extra in proposed_pins:
        conn.execute(
            """
            INSERT OR IGNORE INTO pin_assignments (
                id, project_id, gpio, component_name, direction, status, data_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (pid, PROVISIONAL_ESP32S3_PROJECT_ID, gpio, comp, direction, status, json.dumps(extra), now, now),
        )

    conn.execute(
        """
        INSERT OR IGNORE INTO application_settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        """,
        (
            "workspace_mode",
            json.dumps({"mode": "local_offline", "cloudEnabled": False, "sqliteVersion": SCHEMA_VERSION}),
            now,
        ),
    )


class LocalDatabase:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path.resolve()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self.initialize()

    @classmethod
    def from_base_dir(cls, base_dir: Path, relative_path: str = "data/smart_electric_iot.db") -> "LocalDatabase":
        return cls(_safe_db_path(base_dir, relative_path))

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
        return conn

    def initialize(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                for stmt in MIGRATION_V1_SQL:
                    conn.execute(stmt)
                row = conn.execute(
                    "SELECT version FROM schema_migrations WHERE version = ?",
                    (SCHEMA_VERSION,),
                ).fetchone()
                if not row:
                    conn.execute(
                        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
                        (SCHEMA_VERSION, "phase5_initial_local_schema", utc_now_iso()),
                    )
                _seed_initial_data(conn)
                conn.commit()
            finally:
                conn.close()

    def health(self) -> dict[str, Any]:
        with self._lock:
            conn = self._connect()
            try:
                mig = conn.execute("SELECT MAX(version) AS v FROM schema_migrations").fetchone()
                counts: dict[str, int] = {}
                for tbl in CORE_TABLES:
                    # tbl comes exclusively from hardcoded CORE_TABLES constant.
                    c = conn.execute(f"SELECT COUNT(*) AS cnt FROM {tbl}").fetchone()
                    counts[tbl] = int(c["cnt"]) if c else 0
                return {
                    "status": "ok",
                    "engine": "sqlite3",
                    "sqlite_version": sqlite3.sqlite_version,
                    "schema_version": int(mig["v"]) if mig and mig["v"] is not None else 0,
                    "db_filename": self.db_path.name,
                    "db_size_bytes": self.db_path.stat().st_size if self.db_path.exists() else 0,
                    "table_counts": counts,
                }
            finally:
                conn.close()

    # ---------- Projects ----------

    def list_projects(self) -> list[dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute("SELECT * FROM projects ORDER BY updated_at DESC").fetchall()
                return [self._row_to_project(r) for r in rows]
            finally:
                conn.close()

    def get_project(self, project_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
                return self._row_to_project(row) if row else None
            finally:
                conn.close()

    def upsert_project(self, payload: dict[str, Any]) -> dict[str, Any]:
        now = utc_now_iso()
        project_id = str(payload.get("id") or _new_id("proj")).strip()
        name = str(payload.get("name") or "Untitled Project").strip()[:160]
        description = str(payload.get("description") or "").strip()[:1000]
        board_profile_id = str(payload.get("board_profile_id") or "").strip() or None
        mcu_target = str(payload.get("mcu_target") or "").strip() or None
        status = str(payload.get("status") or "draft").strip()[:40]
        is_provisional = 1 if payload.get("is_provisional", True) else 0
        data_obj = payload.get("data") if isinstance(payload.get("data"), dict) else {}

        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute("SELECT created_at FROM projects WHERE id = ?", (project_id,)).fetchone()
                created_at = existing["created_at"] if existing else now
                conn.execute(
                    """
                    INSERT INTO projects (
                        id, name, description, board_profile_id, mcu_target,
                        status, is_provisional, data_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        name = excluded.name,
                        description = excluded.description,
                        board_profile_id = excluded.board_profile_id,
                        mcu_target = excluded.mcu_target,
                        status = excluded.status,
                        is_provisional = excluded.is_provisional,
                        data_json = excluded.data_json,
                        updated_at = excluded.updated_at
                    """,
                    (
                        project_id,
                        name,
                        description,
                        board_profile_id,
                        mcu_target,
                        status,
                        is_provisional,
                        json.dumps(data_obj),
                        created_at,
                        now,
                    ),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
                return self._row_to_project(row)
            finally:
                conn.close()

    def delete_project(self, project_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    @staticmethod
    def _row_to_project(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "name": row["name"],
            "description": row["description"],
            "board_profile_id": row["board_profile_id"],
            "mcu_target": row["mcu_target"],
            "status": row["status"],
            "is_provisional": bool(row["is_provisional"]),
            "data": json.loads(row["data_json"] or "{}"),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    # ---------- Generic Allowlisted Collections ----------

    def _resolve_collection(self, collection: str) -> str:
        table = COLLECTION_TABLES.get(collection)
        if not table:
            raise ValueError(f"Unsupported collection: {collection}")
        return table

    def list_records(self, collection: str, limit: int = 200) -> list[dict[str, Any]]:
        table = self._resolve_collection(collection)
        safe_limit = max(1, min(int(limit), 1000))
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    f"SELECT id, data_json, created_at, updated_at FROM {table} ORDER BY updated_at DESC LIMIT ?",
                    (safe_limit,),
                ).fetchall()
                results: list[dict[str, Any]] = []
                for row in rows:
                    item = json.loads(row["data_json"] or "{}")
                    if isinstance(item, dict):
                        item["id"] = row["id"]
                        item.setdefault("createdAt", row["created_at"])
                        item["updatedAt"] = row["updated_at"]
                        results.append(item)
                return results
            finally:
                conn.close()

    def upsert_record(self, collection: str, record: dict[str, Any], record_id: Optional[str] = None) -> dict[str, Any]:
        table = self._resolve_collection(collection)
        now = utc_now_iso()
        rid = str(record_id or record.get("id") or _new_id(collection[:4])).strip()
        payload = {k: v for k, v in record.items() if k != "id"}
        data_json = json.dumps(payload)

        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute(f"SELECT created_at FROM {table} WHERE id = ?", (rid,)).fetchone()
                created_at = existing["created_at"] if existing else now

                if table == "homes" or table == "rooms" or table == "schedules" or table == "automation_scenes":
                    name = str(payload.get("name") or "")[:160]
                    conn.execute(
                        f"""
                        INSERT INTO {table} (id, name, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET name=excluded.name, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, name, data_json, created_at, now),
                    )
                elif table == "hardware_configurations":
                    name = str(payload.get("name") or "Hardware Config")[:160]
                    proj = str(payload.get("projectId") or payload.get("project_id") or "") or None
                    board = str(payload.get("boardId") or payload.get("board_profile_id") or "") or None
                    conn.execute(
                        """
                        INSERT INTO hardware_configurations (id, project_id, name, board_profile_id, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET
                            project_id=excluded.project_id, name=excluded.name,
                            board_profile_id=excluded.board_profile_id,
                            data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, proj, name, board, data_json, created_at, now),
                    )
                elif table == "pin_assignments":
                    proj = str(payload.get("projectId") or payload.get("project_id") or "") or None
                    gpio = int(payload.get("gpio", -1))
                    comp = str(payload.get("componentName") or payload.get("component_name") or "")[:160]
                    direction = str(payload.get("direction") or "")[:40]
                    status = str(payload.get("status") or "provisional")[:40]
                    conn.execute(
                        """
                        INSERT INTO pin_assignments (id, project_id, gpio, component_name, direction, status, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET
                            project_id=excluded.project_id, gpio=excluded.gpio,
                            component_name=excluded.component_name, direction=excluded.direction,
                            status=excluded.status, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, proj, gpio, comp, direction, status, data_json, created_at, now),
                    )
                elif table == "mcu_profiles":
                    name = str(payload.get("name") or "")[:160]
                    fam = str(payload.get("familyGroup") or payload.get("family_group") or "ESP32")[:40]
                    conn.execute(
                        """
                        INSERT INTO mcu_profiles (id, name, family_group, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET name=excluded.name, family_group=excluded.family_group, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, name, fam, data_json, created_at, now),
                    )
                elif table == "board_profiles":
                    name = str(payload.get("name") or "")[:160]
                    target = str(payload.get("mcuTarget") or payload.get("mcu_target") or "")[:40]
                    conn.execute(
                        """
                        INSERT INTO board_profiles (id, name, mcu_target, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET name=excluded.name, mcu_target=excluded.mcu_target, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, name, target, data_json, created_at, now),
                    )
                elif table == "product_channels":
                    proj = str(payload.get("projectId") or payload.get("project_id") or "") or None
                    ptype = str(payload.get("productType") or payload.get("product_type") or "light")[:40]
                    cidx = int(payload.get("channelIndex") or payload.get("channel_index") or 0)
                    label = str(payload.get("label") or "")[:120]
                    conn.execute(
                        """
                        INSERT INTO product_channels (id, project_id, product_type, channel_index, label, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id, product_type=excluded.product_type, channel_index=excluded.channel_index, label=excluded.label, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, proj, ptype, cidx, label, data_json, created_at, now),
                    )
                elif table == "components":
                    name = str(payload.get("name") or "")[:160]
                    cat = str(payload.get("category") or "general")[:60]
                    conn.execute(
                        """
                        INSERT INTO components (id, name, category, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET name=excluded.name, category=excluded.category, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, name, cat, data_json, created_at, now),
                    )
                elif table == "bom_items":
                    proj = str(payload.get("projectId") or payload.get("project_id") or "") or None
                    part = str(payload.get("partName") or payload.get("part_name") or "")[:160]
                    qty = int(payload.get("quantity") or 1)
                    conn.execute(
                        """
                        INSERT INTO bom_items (id, project_id, part_name, quantity, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id, part_name=excluded.part_name, quantity=excluded.quantity, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, proj, part, qty, data_json, created_at, now),
                    )
                elif table == "device_configs":
                    dev_id = str(payload.get("deviceId") or payload.get("device_id") or "") or None
                    cfg_key = str(payload.get("configKey") or payload.get("config_key") or "default")[:80]
                    conn.execute(
                        """
                        INSERT INTO device_configs (id, device_id, config_key, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET device_id=excluded.device_id, config_key=excluded.config_key, data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, dev_id, cfg_key, data_json, created_at, now),
                    )
                else:
                    conn.execute(
                        f"""
                        INSERT INTO {table} (id, data_json, created_at, updated_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at
                        """,
                        (rid, data_json, created_at, now),
                    )

                conn.commit()
                out = dict(payload)
                out["id"] = rid
                out["createdAt"] = created_at
                out["updatedAt"] = now
                return out
            finally:
                conn.close()

    def delete_record(self, collection: str, record_id: str) -> bool:
        table = self._resolve_collection(collection)
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(f"DELETE FROM {table} WHERE id = ?", (record_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    # ---------- Connected Devices ----------

    def list_devices(self) -> list[dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute("SELECT * FROM connected_devices ORDER BY updated_at DESC").fetchall()
                out: list[dict[str, Any]] = []
                for row in rows:
                    item = json.loads(row["data_json"] or "{}")
                    item["id"] = row["id"]
                    item["device_id"] = row["device_id"]
                    item["name"] = row["name"]
                    item["mcuModel"] = row["mcu_model"]
                    item["boardProfileId"] = row["board_profile_id"]
                    item["firmwareVersion"] = row["firmware_version"]
                    item["channelCount"] = row["channel_count"]
                    item["connectionStatus"] = row["connection_status"]
                    item["localIp"] = row["local_ip"]
                    item["mdnsHostname"] = row["mdns_hostname"]
                    item["lastSeenAt"] = row["last_seen_at"]
                    item["createdAt"] = row["created_at"]
                    item["updatedAt"] = row["updated_at"]
                    out.append(item)
                return out
            finally:
                conn.close()

    def upsert_device(self, payload: dict[str, Any], record_id: Optional[str] = None) -> dict[str, Any]:
        now = utc_now_iso()
        device_id = str(payload.get("device_id") or payload.get("deviceId") or _new_id("DEV")).strip()
        rid = str(record_id or payload.get("id") or device_id).strip()
        name = str(payload.get("name") or device_id).strip()[:120]
        mcu_model = str(payload.get("mcuModel") or payload.get("mcu_model") or payload.get("chip") or "")[:80]
        board_profile_id = str(payload.get("boardProfileId") or payload.get("board_profile_id") or "") or None
        fw_ver = str(payload.get("firmwareVersion") or payload.get("firmware_version") or "0.1.0")[:40]
        channels_val = payload.get("channels")
        ch_count = int(payload.get("channelCount") or payload.get("channel_count") or (len(channels_val) if isinstance(channels_val, list) else 0))
        conn_status = str(payload.get("connectionStatus") or payload.get("connection_status") or "offline")[:40]
        local_ip = str(payload.get("localIp") or payload.get("local_ip") or "") or None
        mdns = str(payload.get("mdnsHostname") or payload.get("mdns_hostname") or "") or None
        last_seen = payload.get("lastSeenAt") or payload.get("last_seen_at") or None

        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute("SELECT created_at FROM connected_devices WHERE id = ?", (rid,)).fetchone()
                created_at = existing["created_at"] if existing else now
                conn.execute(
                    """
                    INSERT INTO connected_devices (
                        id, device_id, name, mcu_model, board_profile_id, firmware_version,
                        channel_count, connection_status, local_ip, mdns_hostname, last_seen_at,
                        data_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        device_id=excluded.device_id, name=excluded.name, mcu_model=excluded.mcu_model,
                        board_profile_id=excluded.board_profile_id, firmware_version=excluded.firmware_version,
                        channel_count=excluded.channel_count, connection_status=excluded.connection_status,
                        local_ip=excluded.local_ip, mdns_hostname=excluded.mdns_hostname,
                        last_seen_at=excluded.last_seen_at, data_json=excluded.data_json,
                        updated_at=excluded.updated_at
                    """,
                    (
                        rid,
                        device_id,
                        name,
                        mcu_model,
                        board_profile_id,
                        fw_ver,
                        ch_count,
                        conn_status,
                        local_ip,
                        mdns,
                        last_seen,
                        json.dumps(payload),
                        created_at,
                        now,
                    ),
                )
                conn.commit()
                result = dict(payload)
                result["id"] = rid
                result["device_id"] = device_id
                result["createdAt"] = created_at
                result["updatedAt"] = now
                return result
            finally:
                conn.close()

    def delete_device(self, record_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    "DELETE FROM connected_devices WHERE id = ? OR device_id = ?",
                    (record_id, record_id),
                )
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    # ---------- Firmware Build Metadata & Logs (NO binary blobs in SQLite) ----------

    def list_builds(self, limit: int = 100) -> list[dict[str, Any]]:
        safe_limit = max(1, min(int(limit), 500))
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM firmware_builds ORDER BY created_at DESC LIMIT ?",
                    (safe_limit,),
                ).fetchall()
                out: list[dict[str, Any]] = []
                for row in rows:
                    item = json.loads(row["data_json"] or "{}")
                    item["id"] = row["id"]
                    item["project_id"] = row["project_id"]
                    item["build_id"] = row["build_id"]
                    item["chip_target"] = row["chip_target"]
                    item["board_profile_id"] = row["board_profile_id"]
                    item["firmware_version"] = row["firmware_version"]
                    item["status"] = row["status"]
                    item["sha256"] = row["sha256"]
                    item["binary_path"] = row["binary_path"]
                    item["zip_path"] = row["zip_path"]
                    item["size_bytes"] = row["size_bytes"]
                    item["createdAt"] = row["created_at"]
                    item["updatedAt"] = row["updated_at"]
                    out.append(item)
                return out
            finally:
                conn.close()

    def save_build(self, payload: dict[str, Any]) -> dict[str, Any]:
        # Explicitly reject raw binary blobs stored inside SQLite metadata
        if "binary_base64" in payload or "firmware_base64" in payload or "binary_blob" in payload:
            raise ValueError("Firmware binaries must be saved on local disk, never inside SQLite.")
        now = utc_now_iso()
        rid = str(payload.get("id") or _new_id("bld")).strip()
        proj = str(payload.get("project_id") or payload.get("projectId") or "") or None
        build_id = str(payload.get("build_id") or payload.get("buildId") or rid)[:100]
        chip = str(payload.get("chip_target") or payload.get("chipTarget") or payload.get("mcuFamily") or "unknown")[:40]
        board = str(payload.get("board_profile_id") or payload.get("boardProfileId") or "") or None
        fw_ver = str(payload.get("firmware_version") or payload.get("firmwareVersion") or "0.1.0")[:40]
        status = str(payload.get("status") or "generated")[:40]
        sha = str(payload.get("sha256") or "") or None
        bin_path = str(payload.get("binary_path") or "") or None
        zip_path = str(payload.get("zip_path") or "") or None
        size_bytes = int(payload["size_bytes"]) if payload.get("size_bytes") is not None else None

        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute("SELECT created_at FROM firmware_builds WHERE id = ?", (rid,)).fetchone()
                created_at = existing["created_at"] if existing else now
                conn.execute(
                    """
                    INSERT INTO firmware_builds (
                        id, project_id, build_id, chip_target, board_profile_id, firmware_version,
                        status, sha256, binary_path, zip_path, size_bytes, data_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        status=excluded.status, sha256=excluded.sha256, binary_path=excluded.binary_path,
                        zip_path=excluded.zip_path, size_bytes=excluded.size_bytes,
                        data_json=excluded.data_json, updated_at=excluded.updated_at
                    """,
                    (
                        rid, proj, build_id, chip, board, fw_ver,
                        status, sha, bin_path, zip_path, size_bytes,
                        json.dumps(payload), created_at, now,
                    ),
                )
                conn.commit()
                out = dict(payload)
                out["id"] = rid
                out["createdAt"] = created_at
                out["updatedAt"] = now
                return out
            finally:
                conn.close()

    def append_build_log(self, build_record_id: str, line_text: str, stream: str = "stdout") -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    "INSERT INTO build_logs (build_record_id, stream, line_text, created_at) VALUES (?, ?, ?, ?)",
                    (build_record_id, stream[:16], line_text[:2000], utc_now_iso()),
                )
                conn.commit()
            finally:
                conn.close()

    def get_build_logs(self, build_record_id: str, limit: int = 500) -> list[dict[str, Any]]:
        safe_limit = max(1, min(int(limit), 2000))
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT id, stream, line_text, created_at FROM build_logs WHERE build_record_id = ? ORDER BY id ASC LIMIT ?",
                    (build_record_id, safe_limit),
                ).fetchall()
                return [
                    {"id": r["id"], "stream": r["stream"], "text": r["line_text"], "ts": r["created_at"]}
                    for r in rows
                ]
            finally:
                conn.close()

    # ---------- Settings ----------

    def get_settings(self) -> dict[str, Any]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute("SELECT key, value_json FROM application_settings").fetchall()
                return {r["key"]: json.loads(r["value_json"]) for r in rows}
            finally:
                conn.close()

    def set_setting(self, key: str, value: Any) -> None:
        clean_key = key.strip()[:100]
        if not clean_key:
            raise ValueError("Setting key cannot be empty.")
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO application_settings (key, value_json, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                    """,
                    (clean_key, json.dumps(value), utc_now_iso()),
                )
                conn.commit()
            finally:
                conn.close()

    # ---------- Backup / Export ----------

    def export_snapshot(self) -> dict[str, Any]:
        return {
            "schema_version": SCHEMA_VERSION,
            "exported_at": utc_now_iso(),
            "projects": self.list_projects(),
            "devices": self.list_devices(),
            "builds": self.list_builds(200),
            "settings": self.get_settings(),
            "collections": {name: self.list_records(name, 500) for name in COLLECTION_TABLES},
        }
