@echo off
setlocal
cd /d "%~dp0..\.."
if not exist .env (echo Falta .env & pause & exit /b 1)
node --env-file=.env scripts/instalar-scanner.mjs
set "ARY_EXIT=%errorlevel%"
pause
exit /b %ARY_EXIT%
