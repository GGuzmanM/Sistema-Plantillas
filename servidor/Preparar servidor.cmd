@echo off
rem Corre preparar.ps1 sin cambiar la configuración de Windows (el permiso de scripts vale solo para esta ventana).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preparar.ps1"
echo.
pause
