@echo off
chcp 65001 >nul
title 📚 听书 - 手机连接服务器

cd /d "%~dp0"

:: 查找 Python（优先使用虚拟环境）
set PYTHON=python
if exist ".venv\Scripts\python.exe" set PYTHON=.venv\Scripts\python.exe
if exist "..\.venv\Scripts\python.exe" set PYTHON=..\.venv\Scripts\python.exe

%PYTHON% --version >nul 2>&1
if %errorlevel% neq 0 (
    cls
    echo ========================================
    echo    ❌ 没有找到 Python
    echo ========================================
    echo.
    echo   请先安装 Python 3.7+
    echo   下载: https://www.python.org/downloads/
    echo.
    echo   安装时记得勾选:
    echo     ✅ Add Python to PATH
    echo.
    pause
    exit /b 1
)

:: 安装依赖（首次运行静默安装）
%PYTHON% -m pip install qrcode[pil] cryptography -q >nul 2>&1

:: 启动服务
%PYTHON% server.py

:: 如果出错，暂停显示
if %errorlevel% neq 0 (
    echo.
    echo 服务已停止（错误代码: %errorlevel%）
    pause
)
