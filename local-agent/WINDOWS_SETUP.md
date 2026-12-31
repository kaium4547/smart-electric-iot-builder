# Windows 10 Installation Guide — Local Device Agent (Phase 4)

The Local Device Agent runs **only on your own PC (`127.0.0.1:17842`)** using lightweight Python stdlib + `pyserial` + `esptool` so it works smoothly even on a 4GB RAM Windows 10 computer.

## Step 1: Install Python 3.11+
1. Download Python 3.11+ from https://www.python.org/downloads/windows/
2. Check **"Add Python to PATH"** during setup.
3. Verify in Command Prompt: `python --version`

## Step 2: Install USB-to-UART Drivers (if board does not appear in COM ports)
- **CP2102 / CP210x**: Silicon Labs VCP Driver
- **CH340 / CH341 / CH9102**: WCH CH34x Windows Driver
- **FTDI FT232R**: FTDI VCP Driver
- *(ESP32-S3 / ESP32-C3 Native USB uses built-in Windows 10 USB CDC driver.)*

## Step 3: Install & Start the Agent
1. Copy the `local-agent` folder to a convenient folder on Windows 10 (e.g., `C:\SmartElectricAgent\`).
2. Double-click **`install_agent.bat`** once to create `.venv` and install `pyserial` + `esptool`.
3. Double-click **`start_agent.bat`** whenever you want to detect, flash, or monitor ESP devices.
4. Copy the **Session Token** printed in the console and paste it into **USB Device Manager → Session Token** in the web app.

## Security Notes
- Bound strictly to `127.0.0.1` — never exposed to Wi-Fi/LAN or the public internet.
- Rejects requests without the per-session Bearer token (`401`) or from unlisted browser origins (`403`).
- Never executes arbitrary shell commands, never modifies eFuses, and refuses `.zip` files as firmware images.
- Full flash erase is disabled by default in `agent_config.json` (`"allow_erase_flash": false`).
