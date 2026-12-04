@echo off
cd /d "%~dp0..\.."
node scripts/configurar-reunion.mjs
if errorlevel 1 echo No se guardo la reunion.
pause
