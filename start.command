#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

echo "=== 愛車整備状態管理アプリ 起動スクリプト (macOS) ==="

if ! command -v docker >/dev/null 2>&1; then
  echo "エラー: Docker が見つかりません。Docker Desktop をインストールしてください。"
  read -r -p "Enter キーを押して閉じます..."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker Desktop を起動しています..."
  open -a Docker || true
  for i in $(seq 1 60); do
    if docker info >/dev/null 2>&1; then
      break
    fi
    sleep 2
  done
fi

if ! docker info >/dev/null 2>&1; then
  echo "エラー: Docker デーモンが応答しません。Docker Desktop の状態を確認してください。"
  read -r -p "Enter キーを押して閉じます..."
  exit 1
fi

STARTING_URL="file://${ROOT_DIR}/public/starting.html"
if [ -f "data/.update-pending" ]; then
  open "${STARTING_URL}?mode=update" || true
  echo "予約されていたアップデートを適用しています..."
  ./scripts/update-helper.sh --apply
else
  open "${STARTING_URL}" || true
  docker compose up -d
fi

echo "ヘルスチェックを待機しています..."
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:3458/api/health" >/dev/null 2>&1; then
    echo "起動完了: http://127.0.0.1:3458"
    break
  fi
  sleep 1
done

# 起動後のバックグラウンド更新チェック（30日周期）
./scripts/update-helper.sh --check >/dev/null 2>&1 &
