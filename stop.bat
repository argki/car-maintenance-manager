@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo === 愛車整備状態管理アプリ 停止スクリプト (Windows) ===
docker compose down
echo コンテナを停止しました。
timeout /t 3 /nobreak >nul
