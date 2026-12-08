@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   AMD Ryzen 7 9800X3D - 本地展示服务
echo   手势模型将从 vendor\mediapipe 本地加载
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
