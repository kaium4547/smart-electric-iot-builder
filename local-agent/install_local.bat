@echo off
setlocal EnableExtensions
title Smart Electric IoT Builder — Local Installer

cd /d "%~dp0"
set "OFFLINE=0"
if /I "%~1"=="--offline" set "OFFLINE=1"

echo ============================================================
echo   Smart Electric IoT Builder — Windows 10 Local Setup
echo ============================================================
echo Target profile: Lightweight / 4GB RAM / No Docker required
echo.

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3.11+ not found in PATH.
    echo Install Python 3.11+ and check "Add Python to PATH".
    pause
    exit /b 1
)

python -c "import sys; assert sys.version_info >= (3,11), sys.version" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3.11 or newer is required.
    python --version
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/5] Creating Python virtual environment (.venv)...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
) else (
    echo [1/5] Reusing existing virtual environment (.venv).
)

echo [2/5] Installing Python dependencies (pyserial, esptool)...
if "%OFFLINE%"=="1" (
    if not exist "offline_wheels" (
        echo [ERROR] Offline mode requires local-agent\offline_wheels\ folder.
        echo Download wheels once on an online PC: pip download -r requirements.txt -d offline_wheels
        pause
        exit /b 1
    )
    ".venv\Scripts\python.exe" -m pip install --no-index --find-links=offline_wheels -r requirements.txt
) else (
    ".venv\Scripts\python.exe" -m pip install --upgrade pip
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt
)
if errorlevel 1 (
    echo [ERROR] Python dependency installation failed.
    pause
    exit /b 1
)

echo [3/5] Initializing local SQLite database (..\data\smart_electric_iot.db)...
".venv\Scripts\python.exe" -c "from pathlib import Path; from local_db import LocalDatabase; db = LocalDatabase.from_base_dir(Path('..')); h = db.health(); print('SQLite ready:', h['sqlite_version'], 'schema v' + str(h['schema_version']))"
if errorlevel 1 (
    echo [ERROR] SQLite initialization failed.
    pause
    exit /b 1
)

echo [4/5] Checking PlatformIO CLI (optional for local .bin compiling)...
where pio >nul 2>&1
if errorlevel 1 (
    if "%OFFLINE%"=="1" (
        echo [INFO] PlatformIO not found in PATH. In offline mode, restore your cached .platformio folder.
    ) else (
        echo [INFO] PlatformIO not found. To enable local firmware compiling, run:
        echo        ".venv\Scripts\python.exe" -m pip install platformio
    )
) else (
    pio --version
)

echo [5/5] Checking frontend production build (..\dist)...
if exist "..\dist\index.html" (
    echo [OK] Production build found at ..\dist\index.html
) else (
    echo [INFO] ..\dist not built yet. If Node.js is installed, run in project root:
    echo        npm install ^&^& npm run build
)

echo.
echo Setup complete. Next steps:
echo   1. Run check_environment.bat to verify installed tools.
echo   2. Run start_local.bat to launch the local SQLite + USB agent.
echo   3. Open http://127.0.0.1:17842 (or http://localhost:3000 in dev mode).
pause
