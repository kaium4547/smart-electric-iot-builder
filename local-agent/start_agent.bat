@echo off
setlocal
if not exist ".venv\Scripts\python.exe" (
  echo [ERROR] Virtual environment not found. Run install_agent.bat first.
  pause
  exit /b 1
)

echo Starting Smart Electric Local Device Agent on http://127.0.0.1:17842 ...
echo Press Ctrl+C to stop.
".venv\Scripts\python.exe" agent.py
pause
