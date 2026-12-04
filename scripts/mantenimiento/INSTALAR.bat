@echo off
cd /d "%~dp0..\.."
where node >nul 2>&1 || (echo Instala Node.js 22.12 o 24 & pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npm test || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)
echo Ejecuta scripts\mantenimiento\CONFIGURAR.bat para recuperar los .env locales sin publicarlos.
pause
