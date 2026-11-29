#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

echo "=== 愛車整備状態管理アプリ 停止スクリプト (macOS) ==="
docker compose down
echo "コンテナを停止しました。"
