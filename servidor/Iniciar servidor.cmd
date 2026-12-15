@echo off
rem Servidor de usuarios y permisos: arranca PostgreSQL (si no está) y el servidor del programa. Deje la ventana abierta.
title Servidor de plantillas (usuarios y permisos)
set "PG=%USERPROFILE%\PostgreSQL18\pgsql\bin"
set "DATOS=%USERPROFILE%\PostgreSQL18\datos"
"%PG%\pg_ctl.exe" -D "%DATOS%" status >nul 2>&1 || start "" /b "%PG%\pg_ctl.exe" -D "%DATOS%" -l "%DATOS%\registro.log" start
timeout /t 4 /nobreak >nul
cd /d "%~dp0"
:otra
node servidor.js
echo El servidor se cerro. Se vuelve a abrir en 10 segundos (cierre esta ventana para apagarlo).
timeout /t 10 >nul
goto otra
