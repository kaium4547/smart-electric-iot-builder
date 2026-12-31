# Smart Electric IoT Builder — Windows 10 Offline Setup Guide

Target hardware profile:
- **OS:** Windows 10 Pro 22H2 (64-bit)
- **CPU:** Intel Core i5-4200U
- **RAM:** 4 GB
- **Storage:** SSD
- **No Docker / No Android Studio / No Cloud / No Firebase required.**

## 1. One-Time Preparation (While Online)

1. Install **Python 3.11+** (check **Add Python to PATH**).
2. Install USB-to-UART drivers matching your boards:
   - **CP210x** (Silicon Labs)
   - **CH340 / CH341 / CH9102** (WCH)
   - **FTDI FT232R** (FTDI)
3. Install **Node.js 20 LTS** (only needed when rebuilding the frontend).
4. Run `local-agent\install_local.bat`.
5. Build the static frontend once from the project root:
   ```bat
   npm install
   npm run build
   ```
6. Optional — enable local `.bin` compiling with PlatformIO:
   ```bat
   local-agent\.venv\Scripts\python.exe -m pip install platformio
   ```
   Compile one sample ESP32-S3 and one ESP8266 project once while online so PlatformIO caches toolchains in `%USERPROFILE%\.platformio\`.

## 2. Creating an Offline Installer Cache (Optional)

Before disconnecting internet permanently, download wheel packages once:
```bat
cd local-agent
pip download -r requirements.txt -d offline_wheels
```
Later, install without internet using:
```bat
install_local.bat --offline
```

## 3. Daily Offline Operation

1. Double-click `local-agent\start_local.bat`.
2. Copy the **Session Token** printed in the console window.
3. Open `http://127.0.0.1:17842/` in Chrome/Edge (no internet required).
4. Go to **Local Settings & Security** and paste the Session Token to connect **SQLite (`data/smart_electric_iot.db`)**.
5. Use **Schematic & Pin Map** to audit EasyEDA CSV/JSON pin maps, **Hardware Configurator** to generate PlatformIO ZIP bundles, **USB Device Manager** to identify chips, flash valid `.bin` files, and monitor serial logs.
6. Run `local-agent\stop_local.bat` when finished.

## 4. Safety & Security Rules

- Agent binds strictly to `127.0.0.1:17842` (never public network).
- All SQLite queries are parameterized; firmware `.bin` files stay on local disk (`data/builds/`), never inside SQLite.
- Source `.zip` bundles are always rejected as flashable binaries.
- Never flash ESP32 firmware onto ESP8266 hardware or vice versa.
- Never connect 220–240V AC mains without proper fuse, MOV, isolation, creepage clearance, and certified enclosure.

## 5. Status Transparency

Running `install_local.bat` prepares your PC environment. Real USB detection, `esptool` chip ID, firmware compilation, and flashing must always be verified directly on your physical ESP boards.
