@echo off
chcp 65001 >nul
title 通关学院 - 海关报关新手过渡实训平台
cd /d "%~dp0"

if not exist node_modules (
  echo [首次启动] 正在安装依赖包，请稍候...
  call npm install
)

:: 1. 如果开发服务 (5173) 已经在运行，直接秒开网页
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 5173); $c.Close(); exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  start "" http://localhost:5173
  exit /b 0
)

:: 2. 如果本地生产服务 (8787) 已经在运行，直接秒开网页
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 8787); $c.Close(); exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  start "" http://127.0.0.1:8787
  exit /b 0
)

:: 3. 如果还没构建前端静态包，自动构建一次
if not exist dist\web\index.html (
  echo [准备界面] 正在构建本地网页资源，请稍候...
  call npm run build
)

echo ========================================================
echo   通关学院 - 海关报关新手过渡实训平台 启动中...
echo   访问地址：http://127.0.0.1:8787
echo   (使用期间请保持此窗口最小化运行，关闭窗口即停止服务)
echo ========================================================

:: 延迟 2 秒自动弹出默认浏览器
start "" /b powershell -NoProfile -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8787'"
call npm start
pause
