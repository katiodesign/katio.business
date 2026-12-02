@echo off
chcp 65001 >nul
cd /d "%~dp0"
"%~dp0.local\postgresql\pgsql\bin\pg_ctl.exe" -D "%~dp0.local\datos-postgresql" -m fast -w stop
pause
