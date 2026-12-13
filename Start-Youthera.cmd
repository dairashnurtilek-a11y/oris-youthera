@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or later from nodejs.org first.
  pause
  exit /b 1
)
node --env-file-if-exists=.local/google.env server.mjs --open
pause
