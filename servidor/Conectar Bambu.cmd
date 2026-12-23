@echo off
rem Pide los datos de la Bambu Lab H2D, los prueba y los guarda para el servidor (solo escucha, no le manda ordenes).
title Conectar la Bambu Lab H2D
chcp 65001 >nul
cd /d "%~dp0"
node conectar-bambu.js
pause
