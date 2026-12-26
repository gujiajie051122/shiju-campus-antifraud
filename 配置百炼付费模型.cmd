@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where pwsh.exe >nul 2>&1
if errorlevel 1 goto console
pwsh.exe -NoProfile -STA -File ".\scripts\setup-bailian.ps1"
if not errorlevel 1 exit /b 0
:console
node scripts/setup-bailian.mjs
pause
