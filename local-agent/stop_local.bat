@echo off
setlocal EnableExtensions
title Stop Smart Electric Local Agent

cd /d "%~dp0"

if not exist ".agent.pid" (
    echo [INFO] No .agent.pid file found. Agent may not be running.
    pause
    exit /b 0
)

set /p AGENT_PID=<.agent.pid
echo Stopping Local Device Agent PID %AGENT_PID%...
taskkill /PID %AGENT_PID% /T /F >nul 2>&1
if errorlevel 1 (
    echo [INFO] Process %AGENT_PID% was not running.
) else (
    echo [OK] Local Device Agent stopped cleanly.
)
del /Q ".agent.pid" >nul 2>&1
pause
