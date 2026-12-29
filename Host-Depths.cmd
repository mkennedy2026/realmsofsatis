@echo off
setlocal
cd /d "%~dp0"
set SATIS_REALM=2
if not exist node_modules\.bin\tsx.cmd call npm ci
if not exist node_modules\.bin\tsx.cmd goto fail
call node_modules\.bin\tsx.cmd server\host.ts
pause
exit /b
:fail
echo Install Node.js 22.12 or newer with npm and try again.
pause
