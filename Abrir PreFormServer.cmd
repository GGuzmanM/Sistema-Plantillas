@echo off
rem PreFormServer (Formlabs Local API) para la Fuse: el PreForm sin ventana. Dejar esta ventana abierta mientras se usa la Fuse en el programa.
title PreFormServer - Fuse
if not exist "C:\PreFormServer\PreFormServer.exe" (echo No esta instalado en C:\PreFormServer. & pause & exit /b 1)
"C:\PreFormServer\PreFormServer.exe" --port 44388
pause
