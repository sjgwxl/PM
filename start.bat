@echo off
chcp 65001 >nul 2>&1
title 项目管理助手

echo.
echo  ========================================
echo    项目管理助手 - 启动中...
echo  ========================================
echo.

:: 检查 Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js，请先安装 Node.js (https://nodejs.org)
    echo.
    pause
    exit /b 1
)

:: 显示 Node.js 版本
for /f "tokens=*" %%i in ('node -v') do set NODE_VER=%%i
echo [信息] Node.js 版本: %NODE_VER%

:: 检查是否首次运行（无 node_modules）
if not exist "node_modules" (
    echo [信息] 首次运行，正在安装依赖...
    call npm install
    if %errorlevel% neq 0 (
        echo [错误] 依赖安装失败
        pause
        exit /b 1
    )
)

:: 检查是否需要构建前端
if not exist "dist\index.html" (
    echo [信息] 正在构建前端...
    call npm run build
    if %errorlevel% neq 0 (
        echo [错误] 前端构建失败
        pause
        exit /b 1
    )
)

:: 启动服务器
echo [信息] 正在启动服务器...
echo.
node server.mjs

pause
