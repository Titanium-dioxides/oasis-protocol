@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 22.13 or newer.
  pause
  exit /b 1
)
if not exist "node_modules\ajv" (
  echo Source checkout: run npm ci --ignore-scripts first.
  pause
  exit /b 1
)
set OASIS_PORT=4173
echo Open http://127.0.0.1:4173 in your browser when ready. Press Ctrl+C to stop.
node src\launch.js
if errorlevel 1 pause
