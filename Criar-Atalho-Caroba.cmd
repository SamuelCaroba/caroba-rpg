@echo off
setlocal
title Atalho do Caroba RPG
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\iniciar-caroba.ps1" -InstallShortcut
set "caroba_exit=%ERRORLEVEL%"
pause
exit /b %caroba_exit%
