@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0..\.."
if "%~1"=="" (echo Uso: scripts\mantenimiento\INICIAR_INTERNO_ARY.bat IP_LOCAL [PUERTO] & exit /b 1)
if not exist .env (echo Ejecuta scripts\mantenimiento\CONFIGURAR.bat primero & exit /b 1)
echo Modo HTTP interno sin cifrado. Las contrasenas y datos pueden ser interceptados.
echo HTTPS permanece guardado. Para volver a HTTPS, detenga este proceso y ejecute INICIAR_TODO.bat.
choice /C SN /N /M "Activar HTTP interno temporalmente [S/N]? "
if errorlevel 2 exit /b 0
set "ARY_PORT_LOCAL=28080"
if not "%~2"=="" set "ARY_PORT_LOCAL=%~2"
call npm run start:interno -- "--interno=%~1" "--puerto-interno=%ARY_PORT_LOCAL%"
exit /b %errorlevel%
