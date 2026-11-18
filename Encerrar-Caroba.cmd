@echo off
title Encerrar Caroba RPG
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\iniciar-caroba.ps1" -Stop
if errorlevel 1 pause
