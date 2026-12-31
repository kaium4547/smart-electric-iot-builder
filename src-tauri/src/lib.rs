use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::Manager;

const ALLOWED_CHIP_TARGETS: &[&str] = &[
    "esp8266", "esp32", "esp32s2", "esp32s3", "esp32c2", "esp32c3", "esp32c6", "esp32h2",
];

#[derive(Serialize)]
pub struct StudioHealth {
    pub mode: String,
    pub os: String,
    pub tauri_version: String,
    pub pio_available: bool,
    pub esptool_available: bool,
    pub serial_bridge: String,
}

#[derive(Serialize)]
pub struct SerialPortEntry {
    pub port: String,
    pub description: String,
}

#[derive(Serialize)]
pub struct NativeCommandOutput {
    pub ok: bool,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

fn tool_exists(bin: &str, args: &[&str]) -> bool {
    Command::new(bin)
        .args(args)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn projects_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Could not resolve app local data directory: {e}"))?;
    let dir = base.join("projects");
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create projects folder: {e}"))?;
    Ok(dir)
}

/// Strict confinement helper blocking traversal, separators, and non-JSON extensions.
fn safe_json_path(base: &Path, filename: &str) -> Result<PathBuf, String> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
        || !filename.ends_with(".json")
    {
        return Err("Invalid project filename. Only flat *.json filenames are permitted.".into());
    }
    let resolved = base.join(filename);
    if resolved.parent() != Some(base) {
        return Err("Path confinement violation.".into());
    }
    Ok(resolved)
}

#[tauri::command]
fn studio_health() -> StudioHealth {
    let pio_ok = tool_exists("pio", &["--version"]) || tool_exists("platformio", &["--version"]);
    let esptool_ok = tool_exists("esptool", &["version"])
        || tool_exists("python", &["-m", "esptool", "version"])
        || tool_exists("python3", &["-m", "esptool", "version"]);

    StudioHealth {
        mode: "tauri_desktop".into(),
        os: std::env::consts::OS.into(),
        tauri_version: "2.x".into(),
        pio_available: pio_ok,
        esptool_available: esptool_ok,
        serial_bridge: "native_rust".into(),
    }
}

#[tauri::command]
fn list_serial_ports() -> Result<Vec<SerialPortEntry>, String> {
    let ports = serialport::available_ports().map_err(|e| format!("Serial enumeration failed: {e}"))?;
    Ok(ports
        .into_iter()
        .map(|p| {
            let desc = match p.port_type {
                serialport::SerialPortType::UsbPort(info) => info
                    .product
                    .or(info.manufacturer)
                    .unwrap_or_else(|| format!("USB {:04X}:{:04X}", info.vid, info.pid)),
                serialport::SerialPortType::BluetoothPort => "Bluetooth Serial".into(),
                serialport::SerialPortType::PciPort => "PCI Serial".into(),
                serialport::SerialPortType::Unknown => "Serial Port".into(),
            };
            SerialPortEntry {
                port: p.port_name,
                description: desc,
            }
        })
        .collect())
}

#[tauri::command]
fn save_project_json(app: tauri::AppHandle, filename: String, content: String) -> Result<(), String> {
    if content.len() > 8 * 1024 * 1024 {
        return Err("JSON file exceeds 8 MB safety limit.".into());
    }
    let dir = projects_dir(&app)?;
    let path = safe_json_path(&dir, &filename)?;
    fs::write(&path, content.as_bytes()).map_err(|e| format!("Write failed: {e}"))
}

#[tauri::command]
fn load_project_json(app: tauri::AppHandle, filename: String) -> Result<Option<String>, String> {
    let dir = projects_dir(&app)?;
    let path = safe_json_path(&dir, &filename)?;
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path).map_err(|e| format!("Read failed: {e}"))?;
    Ok(Some(text))
}

#[tauri::command]
fn list_project_files(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let dir = projects_dir(&app)?;
    let mut files = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Read dir failed: {e}"))? {
        if let Ok(item) = entry {
            if let Some(name) = item.file_name().to_str() {
                if name.ends_with(".json") {
                    files.push(name.to_string());
                }
            }
        }
    }
    files.sort();
    Ok(files)
}

fn is_valid_port_name(port: &str) -> bool {
    let trimmed = port.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return false;
    }
    if cfg!(windows) {
        let up = trimmed.to_ascii_uppercase();
        up.starts_with("COM") && up[3..].chars().all(|c| c.is_ascii_digit()) && up.len() >= 4
    } else {
        trimmed.starts_with("/dev/tty")
            && trimmed
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '/' || c == '.' || c == '-' || c == '_')
    }
}

/// Runs `esptool chip_id` directly with explicit argument arrays (no shell interpolation).
#[tauri::command]
fn run_esptool_chip_id(port: String, chip_target: String) -> Result<NativeCommandOutput, String> {
    if !is_valid_port_name(&port) {
        return Err("Invalid serial port name.".into());
    }
    let target = chip_target.trim().to_ascii_lowercase();
    if !ALLOWED_CHIP_TARGETS.contains(&target.as_str()) {
        return Err(format!("Unsupported chip target: {target}"));
    }

    let output = Command::new("python")
        .args(["-m", "esptool", "--chip", &target, "--port", port.trim(), "chip_id"])
        .output()
        .map_err(|e| format!("Failed to invoke python -m esptool: {e}"))?;

    Ok(NativeCommandOutput {
        ok: output.status.success(),
        exit_code: output.status.code(),
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            studio_health,
            list_serial_ports,
            save_project_json,
            load_project_json,
            list_project_files,
            run_esptool_chip_id
        ])
        .run(tauri::generate_context!())
        .expect("error while running Smart Electric Studio");
}
