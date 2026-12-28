@echo off
title KIT GTA – Life at KIT Kanpur
echo.
echo  ========================================
echo   KIT GTA – Life at KIT Kanpur
echo  ========================================
echo.
echo  Starting game server on http://localhost:8080
echo.
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo  Node.js is not installed.
    echo  Please install Node.js from https://nodejs.org
    echo  OR use Python: python -m http.server 8080
    pause
    exit /b 1
)
start "" http://localhost:8080
node "%~dp0serve.mjs" 8080
pause
