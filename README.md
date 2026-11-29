# 愛車整備状態管理アプリ (Car Maintenance Manager)

愛車の整備状態（エンジンオイル、オイルフィルタ、タイヤ、ホイール、ウォッシャー液、アンダーコーティング、12ヶ月点検などの法令点検、ワイパーゴム等）を、最終実施日・実施区分（セルフ / 店舗）・純正規格・現在装着中の型番・整備履歴・設置電装品・ソフトウェアバージョン・車両カスタマイズ設定とあわせて一元管理するローカル Web アプリケーションです。

Docker コンテナ上で完結して動作するため、PC（Windows / macOS）本体に Node.js 等をインストールする必要はありません。

詳細な設計は [要件定義書](./docs/requirements.md)、[アーキテクチャ設計書](./docs/architecture.md)、および [開発タスクリスト](./docs/tasks.md) を参照してください。

## 主な特徴

- **行動優先の一覧 UI**: サマリー・グラフや管理パネルは初期折りたたみとし、開いた瞬間に「直近予定・推奨目安が近い項目」が上位に並ぶ整備一覧を確認できます。
- **実運用に根ざした管理機能**:
  - 季節タイヤ等向けの走行距離追跡モード切替（車両 ODO 連動 / 個別・期間管理）とアーカイブ機能
  - 初度登録年月日起算、将来予約（「予定あり」バッジ）、過去店舗名・使用型番の入力補完
  - 車両プロフィールのカスタム項目（アプライドモデル・コーションプレート情報等）
  - 設置電装品台帳（ドラレコ microSD 寿命、ETC 再セットアップ用 19 桁番号等）、ソフトウェアバージョン管理、車両カスタマイズ管理
- **A4 印刷最適化**: 印刷日自動表示、残り日数/超過日数バッジ、縦/横切替、印刷項目の個別選択、ソフトウェアバージョン直前での自動改ページに対応。
- **複数タブリアルタイム同期（SSE）＆ Undo/Redo**: 編集中モーダルを保護しつつ他タブの変更を同期し、`Ctrl+Z` / `Cmd+Z` による取り消しに対応。

## 前提条件

- **Windows**: Docker Desktop（WSL2）がインストールされ、起動していること
- **macOS**: Docker Desktop がインストールされ、起動していること

## 使い方（ダブルクリック起動）

### Windows
- **起動**: `start.bat` をダブルクリック（起動中画面を経てブラウザで `http://127.0.0.1:3458` を開きます）
- **停止**: `stop.bat` をダブルクリック
- **アップデート（再ビルド）**: コード更新後は `update.bat` をダブルクリック

### macOS
- **初回のみ実行権限を付与**:
  ```bash
  chmod +x start.command stop.command update.command scripts/update-helper.sh
  ```
- **起動**: `start.command` をダブルクリック
- **停止**: `stop.command` をダブルクリック
- **アップデート（再ビルド）**: `update.command` をダブルクリック

## データ保存とセキュリティ

- データはすべてホスト側の `./data/maintenance.json` にローカル保存され、外部サーバーへ送信されません。
- ポート公開は `127.0.0.1:3458` に限定されており、LAN 内の他端末からはアクセスできません。

## 開発・テスト用コマンド（コンテナ実行）

本番コンテナ（`runner` ステージ）は本番依存のみを含むため、フォーマット・型チェック・Lint・テスト・ビルドは開発用 `builder` ステージで実行します。

```bash
# 品質チェック・テスト・ビルドの一括実行
docker build --target builder -t car-maint-dev . && docker run --rm -v "$(pwd):/app" -v /app/node_modules car-maint-dev sh -c "pnpm format && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build"

# アプリアイコン（PNG / ICO）の再生成
docker run --rm -v "$(pwd):/app" -w /app python:3-alpine sh -c "pip install --no-cache-dir pillow && python3 scripts/generate-icons.py"

# 本番コンテナの再ビルド＆起動
docker compose up -d --build
```
