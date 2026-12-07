@echo off
REM Starts the booking system in demo mode (no Microsoft account needed).
REM Uses .env.demo and demo-data.json; your .env.local and data.json are not touched.
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
start "" http://localhost:3000
call npm run demo
pause
