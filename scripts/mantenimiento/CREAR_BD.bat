@echo off
cd /d "%~dp0..\.."
if not exist .env (echo Ejecuta scripts\mantenimiento\CONFIGURAR.bat primero & pause & exit /b 1)
call node --env-file=.env scripts/crear-bd.mjs --importar
pause
