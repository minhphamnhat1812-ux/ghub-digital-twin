@echo off
chcp 65001 >nul
title LUK-TK 3D Digital Twin — Web App & Live Sync Server (Port 3000)
cd /d "%~dp0"

where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo ======================================================================
    echo 🚀 ĐANG KHỞI ĐỘNG MÁY CHỦ WEB APP ĐỒNG BỘ THỜI GIAN THỰC (PORT 3000)...
    echo ======================================================================
    start "" "http://localhost:3000/masteri_grand_coast.html"
    node server.js
) else (
    echo [!] Không tìm thấy Node.js, đang mở trực tiếp chế độ Offline...
    start "" "%~dp0masteri_grand_coast.html"
    start "" "%~dp0index.html"
)

