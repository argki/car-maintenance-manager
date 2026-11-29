#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

echo "=== 愛車整備状態管理アプリ アップデートスクリプト (macOS) ==="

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

open "file://${ROOT_DIR}/public/starting.html?mode=update" || true
./scripts/update-helper.sh --apply

for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:3458/api/health" >/dev/null 2>&1; then
    echo "アップデート完了: http://127.0.0.1:3458"
    break
  fi
  sleep 1
done
