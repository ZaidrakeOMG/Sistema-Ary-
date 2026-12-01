@echo off
cd /d "%~dp0"
echo Antes de actualizar, cierra el CMD donde se ejecuta Sistema ARY con Ctrl+C.
call git pull --ff-only origin sistema-astro || (pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npm test || (pause & exit /b 1)
if exist dist rmdir /s /q dist
if exist .astro rmdir /s /q .astro
call npm run build || (pause & exit /b 1)
call npm run actualizar-chat || (pause & exit /b 1)
echo Compilacion nueva lista. Las bases y .env no se modificaron.
call npm start
pause
