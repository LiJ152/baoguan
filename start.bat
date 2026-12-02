@echo off
chcp 65001 >nul
title 通关助手 - 海关报关员 AI 辅助工具
cd /d "%~dp0"
echo ====================================================
echo   通关助手 - 海关报关员 AI 辅助工具 启动中...
echo   前端界面：http://localhost:5173
echo   本地服务：http://localhost:3456
echo ====================================================
if not exist node_modules (
  echo [首次启动] 正在安装依赖包，请稍候...
  call npm install
)
start "" http://localhost:5173
call npm run dev
pause
