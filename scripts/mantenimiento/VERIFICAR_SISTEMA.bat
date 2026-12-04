@echo off
cd /d "%~dp0..\.."
call npm run verificar-sistema -- --integrado
pause
