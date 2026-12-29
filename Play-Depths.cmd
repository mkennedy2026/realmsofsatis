@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\.bin\vite.cmd call npm ci
if not exist node_modules\.bin\vite.cmd goto fail
call npm run preview -- --host 127.0.0.1 --port 4182 --open /?realm=2
exit /b
:fail
echo Install Node.js 22.12 or newer with npm and try again.
pause
