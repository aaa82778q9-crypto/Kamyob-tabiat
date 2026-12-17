@echo off
title Kamyob Tabiat
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed. Check Node.js and internet connection.
    pause
    exit /b 1
  )
)
if not exist .env (
  copy .env.example .env >nul
  echo .env created. Please edit it before production use.
)
echo Starting Kamyob Tabiat...
call npm start
pause
