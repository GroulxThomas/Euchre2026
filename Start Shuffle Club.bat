@echo off
rem Double-click to start Shuffle Club. Keep this window open during the tournament.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" %*
