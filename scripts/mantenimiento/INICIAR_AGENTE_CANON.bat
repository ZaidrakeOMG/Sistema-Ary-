@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0..\.."
if not defined ARY_SCANNER_ORIGIN set /p "ARY_SCANNER_ORIGIN=Escribe la direccion exacta de Sistema ARY (https://nombre:puerto): "
node scripts/scanner-agent.mjs
pause
