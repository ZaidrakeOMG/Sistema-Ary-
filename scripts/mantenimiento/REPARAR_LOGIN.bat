@echo off
cd /d "%~dp0..\.."
echo Deten el Sistema ARY antes de continuar. Este archivo no detiene servicios ni modifica la BD.
call git pull --ff-only origin sistema-astro || (pause & exit /b 1)
if exist dist rmdir /s /q dist
if exist .astro rmdir /s /q .astro
call npm run build || (pause & exit /b 1)
echo Compilacion terminada. Ejecuta INICIAR_TODO.bat o scripts\mantenimiento\INICIAR.bat segun tu instalacion.
pause
