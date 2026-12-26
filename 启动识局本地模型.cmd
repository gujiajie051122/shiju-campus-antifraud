@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 请保持本窗口运行，按 Ctrl+C 停止。
call npm run start:local-ai
if errorlevel 1 pause
