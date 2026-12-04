@echo off
cd /d "%~dp0..\.."
if not exist .env (echo Ejecuta scripts\mantenimiento\CONFIGURAR.bat primero & pause & exit /b 1)
echo Instala LibreOffice y Ghostscript actualizados en el servidor.
echo Configura ARY_SOFFICE_PATH y ARY_GHOSTSCRIPT_PATH en .env con las rutas completas de los ejecutables.
echo Para produccion, ejecuta los motores con cuenta sin privilegios, sin acceso a red ni a datos operativos.
notepad .env
