@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"

echo === 愛車整備状態管理アプリ 起動スクリプト (Windows) ===

where docker >nul 2>&1
if errorlevel 1 (
  echo エラー: Docker が見つかりません。Docker Desktop をインストールしてください。
  pause
  exit /b 1
)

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
  echo エラー: Docker デーモンが応答しません。Docker Desktop の状態を確認してください。
  pause
  exit /b 1
)

:docker_ready

:: WSL keepalive（バックグラウンドでの WSL 自動停止防止）
where wsl >nul 2>&1
if not errorlevel 1 (
  start /min "" cmd /c "wsl -e sh -c \"while true; do sleep 60; done\""
)

set "START_HTML=%~dp0public\starting.html"
set "START_HTML=%START_HTML:\=/%"

if exist "data\.update-pending" (
  start /max "" "file:///%START_HTML%?mode=update"
  echo 予約されていたアップデートを適用しています...
  if exist ".git" (
    git remote get-url origin >nul 2>&1
    if not errorlevel 1 git pull --ff-only origin main
  )
  docker compose up -d --build
  del /f /q "data\.update-pending" >nul 2>&1
  powershell -NoProfile -Command "[int64](Get-Date -UFormat %%s) | Set-Content -Path 'data\.last-update-check'" >nul 2>&1
) else (
  start /max "" "file:///%START_HTML%"
  docker compose up -d
)

echo ヘルスチェックを待機しています...
set /a htries=0
:wait_health
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3458/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto health_ok
timeout /t 1 /nobreak >nul
set /a htries+=1
if !htries! lss 30 goto wait_health
echo 警告: ヘルスチェック応答の待機がタイムアウトしました。ブラウザ画面をご確認ください。
goto after_health

:health_ok
echo 起動完了: http://127.0.0.1:3458

:after_health
:: 起動後の更新チェック（30日経過 & origin/main 差分確認）
if exist ".git" (
  start /min "" powershell -NoProfile -Command "$lastFile='data\.last-update-check'; $pending='data\.update-pending'; $now=[int64](Get-Date -UFormat %%s); $last=0; if (Test-Path $lastFile) { $last=[int64](Get-Content $lastFile -Raw).Trim() }; if (($now - $last) -ge 2592000) { git fetch --quiet origin main 2>$null; if ($LASTEXITCODE -eq 0) { $l=(git rev-parse HEAD 2>$null); $r=(git rev-parse origin/main 2>$null); if ($l -and $r -and ($l -ne $r)) { New-Item -ItemType File -Force -Path $pending | Out-Null }; $now | Set-Content -Path $lastFile } }"
)

exit /b 0
