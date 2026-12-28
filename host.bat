@echo off
rem Starts the game for a party. Keep this window open while you play.
cd /d "%~dp0"
if not exist node_modules call npm ci
call npm run host
pause
