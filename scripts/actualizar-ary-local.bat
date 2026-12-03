@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0.."
echo [1/5] Instalando dependencias...
call npm install --no-audit --no-fund || goto error
echo [2/5] Ejecutando pruebas...
call npm test || goto error
echo [3/5] Compilando Astro...
call npm run build || goto error
echo [4/5] Preparando reuniones y seguridad local...
node --env-file=.env scripts/preparar-actualizacion.mjs || goto error
set "ARY_MEETING_BOOTSTRAP="
echo [5/5] Iniciando Sistema ARY...
call npm start
if errorlevel 1 goto error
exit /b 0
:error
echo Actualizacion detenida. Revisa el error anterior. No se ejecuta un arranque alternativo inseguro.
pause
exit /b 1
