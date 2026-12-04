@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
if not exist .env (echo Falta .env. Recupera tu configuracion local o consulta scripts\mantenimiento\README.md. & pause & exit /b 1)
if not exist dist\server\entry.mjs (echo Falta la compilacion. Ejecuta npm run build antes de iniciar. & pause & exit /b 1)
call npm run start:all
set "ARY_EXIT=%errorlevel%"
pause
exit /b %ARY_EXIT%
