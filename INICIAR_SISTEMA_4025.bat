@echo off
cd /d "%~dp0"
echo Iniciando sistema ARY unificado en puerto 4025...
echo.
echo Abre en Chrome:
echo http://10.20.20.154:4025
echo http://10.20.20.154:4025/reportes.html
echo.
npm run dev
pause
