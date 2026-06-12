@echo off
chcp 65001 >nul
title 📤 部署听书到 GitHub Pages

cd /d "%~dp0"

echo ========================================
echo   📤 部署听书到 GitHub Pages
echo ========================================
echo.
echo  本脚本会将当前目录的文件推送到你的 GitHub 仓库
echo  并自动部署到 GitHub Pages（免费 HTTPS）
echo.

:: 检查 Git
git --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ 找不到 Git！
    echo   请先安装 Git: https://git-scm.com/downloads
    pause
    exit /b 1
)

:: 获取仓库地址
set /p REPO_URL="输入你的 GitHub 仓库地址 (例如 https://github.com/用户名/listen-book.git): "

if "%REPO_URL%"=="" (
    echo ❌ 仓库地址不能为空
    pause
    exit /b 1
)

echo.
echo  正在配置...
echo.

:: 如果没有设置 git 用户信息，设置默认值
git config user.name >nul 2>&1 || git config user.name "listen-book"
git config user.email >nul 2>&1 || git config user.email "listen-book@example.com"

:: 添加远程仓库
git remote remove origin 2>nul
git remote add origin "%REPO_URL%"

echo.
echo  正在提交文件...
echo.

:: 添加所有文件
git add -A

:: 提交
git commit -m "更新听书应用 - %date%"

echo.
echo  正在推送到 GitHub...
echo.
echo  ⚠️  接下来会弹出登录窗口
echo    (如果你设置了 SSH key 则自动推送)
echo    (否则会提示输入 GitHub 用户名和密码/Token）
echo.

:: 推送到 GitHub
git push -u origin main

if %errorlevel% equ 0 (
    echo.
    echo ========================================
    echo   ✅ 推送成功！
    echo ========================================
    echo.
    echo  等 1-2 分钟后访问:
    echo.
    for /f "tokens=*" %%i in ('git remote get-url origin') do set RMT=%%i
    set RMT=!RMT:.git=/!
    set RMT=!RMT:https://github.com/=https://!
    echo  https://你的用户名.github.io/仓库名/
    echo.
    echo  然后在 https://pwabuilder.com 输入这个地址打包 APK
    echo.
) else (
    echo.
    echo ❌ 推送失败！
    echo.
    echo  如果提示认证失败，请用 Personal Access Token:
    echo  1. 打开 https://github.com/settings/tokens
    echo  2. 点 Generate new token (classic)
    echo  3. 勾选 repo 权限 → Generate
    echo  4. 复制 token 作为密码输入
    echo.
)

pause
