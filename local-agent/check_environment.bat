@echo off
setlocal EnableExtensions
title Smart Electric IoT Builder — Environment Check

cd /d "%~dp0"
echo ============================================================
echo   Environment Check (Windows 10 Local-First Offline Mode)
echo ============================================================
echo.

echo [Python]
where python >nul 2>&1 && python --version || echo MISSING: Python 3.11+

echo.
echo [Virtual Environment]
if exist ".venv\Scripts\python.exe" (
    echo OK: .venv found
    ".venv\Scripts\python.exe" -c "import sqlite3; print('OK: sqlite3', sqlite3.sqlite_version)"
    ".venv\Scripts\python.exe" -c "import serial; print('OK: pyserial', serial.__version__)" 2>nul || echo MISSING: pyserial
    ".venv\Scripts\python.exe" -c "import esptool; print('OK: esptool', esptool.__version__)" 2>nul || echo MISSING: esptool
) else (
    echo MISSING: .venv (run install_local.bat)
)

echo.
echo [PlatformIO CLI]
where pio >nul 2>&1 && pio --version || echo OPTIONAL/MISSING: PlatformIO CLI (needed only to compile .bin locally)

echo.
echo [Node.js / Frontend Build]
where node >nul 2>&1 && node --version || echo OPTIONAL/MISSING: Node.js (needed only to rebuild dist/)
if exist "..\dist\index.html" (
    echo OK: ..\dist\index.html exists
) else (
    echo MISSING: ..\dist\index.html (run npm run build)
)

echo.
echo [SQLite Database]
if exist "..\data\smart_electric_iot.db" (
    echo OK: ..\data\smart_electric_iot.db exists
) else (
    echo NOT CREATED YET: will initialize automatically on first start
)

echo.
echo [Offline Cache Folders]
if exist "offline_wheels" (echo OK: offline_wheels found) else (echo INFO: offline_wheels not created)
if exist "%USERPROFILE%\.platformio\packages" (echo OK: PlatformIO cache found in %USERPROFILE%\.platformio) else (echo INFO: PlatformIO package cache not found yet)

echo.
pause
