@echo off
cd /d "%~dp0"
if not exist node_modules call npm.cmd install
if errorlevel 1 goto end
call npm.cmd test
if errorlevel 1 goto end
call npm.cmd run setup:cloud
:end
pause
