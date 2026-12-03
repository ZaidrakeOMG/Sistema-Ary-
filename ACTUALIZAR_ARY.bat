@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
echo Actualizador integral de Sistema ARY
if not exist .env (echo No existe .env. Usa la carpeta de Sistema ARY ya configurada. & pause & exit /b 1)
for /f "delims=" %%B in ('git branch --show-current') do set "ARY_BRANCH=%%B"
if /i not "%ARY_BRANCH%"=="sistema-astro" (echo Debes estar en la rama sistema-astro. No se hicieron cambios. & pause & exit /b 1)
echo Deten primero el Sistema ARY anterior con Ctrl+C. No se cierran procesos ajenos.
call git pull --ff-only origin sistema-astro || (pause & exit /b 1)
call "%~dp0scripts\actualizar-ary-local.bat"
exit /b %errorlevel%
