@echo off
setlocal
echo === Smart Electric IoT Builder - Local Device Agent Installer (Windows 10) ===

where python >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Python 3.11+ was not found in PATH.
  echo Install Python 3.11 or newer from https://www.python.org/downloads/windows/
  echo Be sure to check "Add Python to PATH" during installation.
  pause
  exit /b 1
)

python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)"
if errorlevel 1 (
  echo [ERROR] Python 3.11+ is required.
  python --version
  pause
  exit /b 1
)

if not exist ".venv" (
  echo Creating lightweight virtual environment (.venv)...
  python -m venv .venv
)

call ".venv\Scripts\activate.bat"
echo Upgrading pip and installing minimal dependencies (pyserial, esptool)...
python -m pip install --upgrade pip
python -m pip install -r requirements.txt

echo.
echo [INFO] Checking installed tools:
python -m esptool version
where pio >nul 2>&1 && pio --version || echo [OPTIONAL] PlatformIO CLI not installed (only needed for local firmware compilation).

echo.
echo [DONE] Installation complete. Run start_agent.bat to start the localhost-only agent.
pause
