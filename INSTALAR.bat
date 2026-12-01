@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Instala Node.js 22 o 24 & exit /b 1)
call npm install || exit /b 1
call npm test || exit /b 1
call npm run build || exit /b 1
if not exist .env copy .env.example .env >nul
echo Configura .env y despues ejecuta INICIAR.bat
pause
