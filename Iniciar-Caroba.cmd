@echo off
title Caroba RPG
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\iniciar-caroba.ps1"
if errorlevel 1 pause
