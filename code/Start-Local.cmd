@echo off
cd /d "%~dp0"
if not exist node_modules call npm.cmd install
if errorlevel 1 goto end
call npm.cmd run setup:local
if errorlevel 1 goto end
call npm.cmd run build
if errorlevel 1 goto end
echo Open http://127.0.0.1:8787/ in your browser.
echo Local-only passphrase: compass-local-only
call npm.cmd run server
:end
pause
