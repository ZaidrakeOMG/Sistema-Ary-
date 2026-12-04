@echo off
cd /d "%~dp0..\.."
if not exist .env (echo Falta configurar .env & pause & exit /b 1)
call npm start
pause
