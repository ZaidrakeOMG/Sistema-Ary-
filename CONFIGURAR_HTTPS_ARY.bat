@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configurar-https.ps1" %*
if errorlevel 1 echo No se activo HTTPS. Revisa el mensaje anterior.
pause
