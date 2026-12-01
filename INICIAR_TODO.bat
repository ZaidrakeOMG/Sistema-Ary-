@echo off
cd /d "%~dp0"
if not exist .env (echo Ejecuta CONFIGURAR.bat primero & pause & exit /b 1)
call npm run start:all
pause
