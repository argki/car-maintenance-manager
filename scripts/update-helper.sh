#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

mkdir -p data
LAST_CHECK_FILE="data/.last-update-check"
PENDING_FILE="data/.update-pending"
INTERVAL_SECONDS=$((30 * 24 * 60 * 60))

cmd="${1:-}"

if [ "$cmd" = "--apply" ]; then
  if [ -d ".git" ] && git remote get-url origin >/dev/null 2>&1; then
    echo "最新コードを取得しています..."
    git pull --ff-only origin main || echo "警告: git pull をスキップしました（ローカル変更またはオフライン）"
  fi
  echo "コンテナを再ビルドして起動しています..."
  docker compose up -d --build
  rm -f "$PENDING_FILE"
  date +%s > "$LAST_CHECK_FILE"
  exit 0
fi

if [ "$cmd" = "--check" ]; then
  if [ ! -d ".git" ] || ! git remote get-url origin >/dev/null 2>&1; then
    exit 0
  fi

  now=$(date +%s)
  last=0
  if [ -f "$LAST_CHECK_FILE" ]; then
    last=$(cat "$LAST_CHECK_FILE" 2>/dev/null || echo 0)
  fi

  if [ $((now - last)) -lt "$INTERVAL_SECONDS" ]; then
    exit 0
  fi

  if git fetch --quiet origin main 2>/dev/null; then
    local_rev=$(git rev-parse HEAD 2>/dev/null || echo "")
    remote_rev=$(git rev-parse origin/main 2>/dev/null || echo "")
    if [ -n "$local_rev" ] && [ -n "$remote_rev" ] && [ "$local_rev" != "$remote_rev" ]; then
      touch "$PENDING_FILE"
    fi
    echo "$now" > "$LAST_CHECK_FILE"
  fi
  exit 0
fi

echo "Usage: $0 [--check | --apply]" >&2
exit 1
