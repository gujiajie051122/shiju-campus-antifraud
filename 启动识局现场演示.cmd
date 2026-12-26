@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node_modules\wrangler" (
  echo 请在联网准备阶段安装 Node.js 24 并执行 npm ci。
  pause
  exit /b 1
)
if not exist "dist\server\wrangler.json" (
  echo 首次使用请先执行 npm run build。
  pause
  exit /b 1
)
echo 请保持窗口运行，按 Ctrl+C 停止。
call npm run demo
if errorlevel 1 pause
