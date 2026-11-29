@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"

echo === 愛車整備状態管理アプリ アップデートスクリプト (Windows) ===

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker Desktop を起動しています...
  if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
    start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
  )
  set /a tries=0
  :wait_docker
  timeout /t 2 /nobreak >nul
  docker info >nul 2>&1
  if not errorlevel 1 goto docker_ready
  set /a tries+=1
  if !tries! lss 60 goto wait_docker
  echo エラー: Docker デーモンが応答しません。
  pause
  exit /b 1
)

:docker_ready
set "START_HTML=%~dp0public\starting.html"
set "START_HTML=%START_HTML:\=/%"
start /max "" "file:///%START_HTML%?mode=update"

if exist ".git" (
  git remote get-url origin >nul 2>&1
  if not errorlevel 1 git pull --ff-only origin main
)

docker compose up -d --build
if exist "data\.update-pending" del /f /q "data\.update-pending" >nul 2>&1
if not exist "data" mkdir data
powershell -NoProfile -Command "[int64](Get-Date -UFormat %%s) | Set-Content -Path 'data\.last-update-check'" >nul 2>&1

echo アップデート完了: http://127.0.0.1:3458
timeout /t 3 /nobreak >nul
