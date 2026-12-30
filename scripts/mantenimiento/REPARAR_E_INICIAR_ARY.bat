@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0..\.."
title Reparar e iniciar Sistema ARY
echo Deten el Sistema ARY anterior con Ctrl+C antes de continuar.
echo No se cambiaran usuarios, base de datos, certificados ni configuracion.
if not exist .env (echo ERROR: No se encontro .env en la carpeta del sistema. & goto error)
where node >nul 2>nul || (echo ERROR: Node.js no esta instalado o no aparece en PATH. & goto error)
where npm >nul 2>nul || (echo ERROR: npm no esta disponible. & goto error)
if not exist node_modules\astro (echo ERROR: Faltan dependencias. Ejecuta npm install y vuelve a intentar. & goto error)
echo Compilando Sistema ARY. Espera por favor...
call npm run build
if errorlevel 1 goto error
echo.
echo Selecciona como inicias normalmente:
echo [1] Inicio normal con configuracion actual
 echo [2] Inicio interno HTTP con IP y puerto 28080
echo [3] Salir sin iniciar
choice /C 123 /N /M "Opcion: "
if errorlevel 3 exit /b 0
if errorlevel 2 goto interno
call npm run start:all
if errorlevel 1 goto error
goto fin
:interno
echo Usando IP 10.20.20.154 y puerto 28080.
echo HTTP no cifra contrasenas ni datos; usar solo en la red interna autorizada.
call npm run start:interno -- --interno=10.20.20.154 --puerto-interno=28080
if errorlevel 1 goto error
goto fin
:error
echo.
echo No se pudo completar. Comparte las lineas del error sin enviar contrasenas ni archivos .env.
pause
exit /b 1
:fin
echo Sistema detenido.
pause
exit /b 0
