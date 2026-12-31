@echo off
setlocal EnableExtensions
title Smart Electric IoT Builder — Local Agent

cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found. Run install_local.bat first.
    pause
    exit /b 1
)

if not exist "..\data\builds" mkdir "..\data\builds"

echo Starting Smart Electric Local Device Agent (127.0.0.1:17842)...
echo Press Ctrl+C or run stop_local.bat to stop safely.
echo.
if exist "..\dist\index.html" (
    echo Static UI detected: http://127.0.0.1:17842/
) else (
    echo Note: ..\dist not found. Run "npm run build" in project root to serve UI offline from agent.
)
echo.

".venv\Scripts\python.exe" agent.py
pause
