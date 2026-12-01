@echo off
cd /d "%~dp0public"
echo Iniciando frontend en puerto 3889...
npx http-server . -p 3889 -a 0.0.0.0
pause
