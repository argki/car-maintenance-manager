# 愛車整備状態管理アプリ 開発タスクリスト

[要件定義書](./requirements.md) および [アーキテクチャ設計書](./architecture.md) に基づく実装タスク一覧。

## Step 1: 基盤・Docker 環境・データモデル設計
- [x] **最新安定バージョンの事前確認**
  - `node:26-alpine` 等の Node.js Active LTS、パッケージマネージャ（`pnpm`）、GitHub Actions、主要依存パッケージ（React, Vite, Hono, Recharts, Lucide React, TypeScript, Vitest, ESLint, Prettier）の最新安定版を確認する
- [x] **プロジェクト初期化・構成整備**
  - `package.json`、`pnpm-workspace.yaml`、`tsconfig.json`、`tsconfig.server.json`、`vite.config.ts`、`vitest.config.ts`、`eslint.config.js`、`.prettierrc`、`.dockerignore` 作成
  - `index.html` および `pnpm-lock.yaml` の整備
- [x] **Docker / Docker Compose 環境構築**
  - `Dockerfile`（マルチステージビルド：`builder` / `runner`）作成
  - `compose.yaml` 作成（`127.0.0.1:3458:3458` 限定公開、`./data:/app/data` ボリュームマウント、ヘルスチェック設定）
- [x] **データモデル・型定義・プリセット定義（`src/shared/types.ts`, `src/shared/presets.ts`）**
  - `VehicleProfile`（統合車両名・型式・型式指定番号・類別区分番号・車台番号・初度登録年月日・カスタム項目 `customFields`）, `MaintenanceItem`（`kmTrackingMode`, `useFirstRegistrationAsBaseline`, `plannedPart` 含む）, `MaintenanceRecord`, `InstalledEquipment`, `SystemVersionEntry`（`performer`, `shopName` 含む）, `VehicleCustomizationSetting`, `AppSettings`, `MaintenanceStore` の型定義
  - 初期プリセットおよびソフトウェアバージョン項目プリセットの定義

## Step 2: ドメインロジック実装・単体テスト（`src/shared/`）
- [x] **ステータス判定・推奨目安算出ロジック**
  - 過去実績・将来予定（「予定あり」分離）・周期（月数 / km）・`kmTrackingMode`・初度登録起算・車両の現在 ODO・手動予定日から推奨目安日・推奨目安 km・残日数・残 km・`MaintenanceStatus`（`ok` / `due_soon` / `overdue` / `unscheduled` / `archived`）を自動算出するロジック
- [x] **和暦・西暦変換モジュール**
  - 内部西暦 ⇔ 和暦表示変換（`2026 (R8)` 等）
- [x] **サマリー・費用集計・CSV パーサ／エクスポータ**
  - KPI 集計（要対応件数、まもなく件数、年間費用・セルフ／店舗内訳、月別・カテゴリ別集計）
  - UTF-8（厳密判定）／Shift-JIS 自動判別 CSV インポートパーサ、および UTF-8 BOM 付き CSV エクスポート
- [x] **単体テスト作成（Vitest）**
  - ステータス判定境界値、和暦変換、集計、CSV 入出力の全単体テスト

## Step 3: ローカル API・永続化層・SSE 同期実装（`src/server/`）
- [x] **JSON 永続化ストア（`src/server/store.ts`）**
  - `/app/data/maintenance.json` への安全な読み書き（`.tmp` 経由のアトミック書き込み）
- [x] **Hono API エンドポイント（`src/server/app.ts`, `src/server/index.ts`）**
  - `GET /api/health`（`Access-Control-Allow-Origin: *` 付与）、`GET /api/store`
  - 車両 CRUD（`/api/vehicles`, `/api/vehicles/:id`、`customFields` 対応）
  - 整備項目 CRUD（`/api/items`, `/api/items/:id`）
  - 整備記録 CRUD（`/api/records`, `/api/records/:id`、装着型番・予定型番連動オプション含む）
  - 設置電装品 CRUD（`/api/equipments`, `/api/equipments/:id`）、ソフトウェアバージョン CRUD（`/api/system-versions`, `/api/system-versions/:id`）、車両カスタマイズ CRUD（`/api/customizations`, `/api/customizations/:id`）
  - 設定更新（`PUT /api/settings`）、CSV インポート（`POST /api/import-csv`）、JSON エクスポート／インポート（`GET /api/export`, `POST /api/import`）
  - SSE リアルタイム同期（`GET /api/events`、`X-Client-Id` 識別・ハートビート）
- [x] **API 単体テスト（`src/server/app.test.ts`）**

## Step 4: フロントエンド UI 設計・実装（`src/client/`）
- [x] **デザインシステム・テーマ定義**
  - ステータス別カラーシステム（`due_soon`: 青系ティント＋残り日数バッジ、`overdue`: アンバー系注意表示、`archived`: グレー系ミュート表示・赤色不使用）
  - ボタン折り返し防止（`white-space: nowrap; flex-shrink: 0;`）
- [x] **車両セレクタ・ヘッダー・保存状態バッジ**
  - 統合車両名＋`[車台番号]` による車両切り替え、保存状態バッジ（「ローカル保存済み」／「保存中...」）、Undo / Redo ボタン
- [x] **サマリーダッシュボード & グラフ（初期折りたたみ）**
  - KPI カード（管理項目数、期限超過、まもなく時期、年間費用・セルフ/店舗内訳）
  - 費用・実施回数グラフ（Recharts、ツールチップ降順表示）
- [x] **整備項目一覧テーブル & 狭幅コンパクトカード（1100px 以下対応）**
  - 一覧直上右端に青色の「＋ 整備項目を追加」ボタン配置（操作列は「履歴・記録」を上段全幅、「編集」「複製」を下段にグリッド配置）
  - 全項目統合ビュー / カテゴリ別グループビュー切り替え
  - ソート（直近予定・推奨目安が近い順［未設定は下位配置］・最終実施日順・カテゴリ順）、フィルタ（カテゴリ・ステータス・セルフ/店舗・検索・アーカイブ表示トグル）
  - `1100px` 以下でのコンパクトカードリスト表示切り替え
- [x] **整備記録登録・項目編集・履歴タイムラインモーダル**
  - メンテ記録モーダル（実施日/予定日、セルフ／店舗、店舗名補完、作業内容補完、使用型番補完、現在装着型番/予定型番の更新トグル、走行距離、部品代・工賃・費用、メモ）
  - 項目編集モーダル（純正規格、現在装着型番、推奨周期［月数・km］、距離追跡モード、初度登録起算、手動予定日、アーカイブ設定、編集モーダル内からの削除導線）
  - 項目別の過去履歴タイムライン表示（セルフ／店舗バッジ・型番・費用・走行距離の履歴追跡）
  - 誤操作防止削除ダイアログ、`Esc` クローズ、IME 変換中（`isComposing`）保護、Undo/Redo
- [x] **管理・データ移行・設定パネル（初期折りたたみ）**
  - 車両プロフィール管理（統合車両名・型式・型式指定番号・類別区分番号・車台番号・初度登録年月日・ナンバー・現在 ODO 更新・車検満了日・カスタム項目 `customFields`）
  - 設置電装品管理（ドラレコ＆microSD寿命・フォーマット管理、ETC再セットアップ用19桁管理番号・型式登録番号等、その他電装品）
  - ソフトウェアバージョン管理（標準種別選択時は項目名自動設定、更新方法のセルフ/店舗＋店舗名補完、モーダルによる追加・編集・削除、一覧表内インライン入力欄なし）
  - 車両カスタマイズ管理（検索・変更済フィルタ、モーダルによる追加・編集・削除、一覧表内インライン入力欄なし）
  - CSV インポート（プレビュー付き）、CSV/JSON エクスポート、JSON バックアップ復元、しきい値設定
- [x] **複数タブ SSE 同期**
  - 編集モーダル入力中の上書き保護、再接続時自動同期、表示状態（車両・フィルタ・折りたたみ）のウィンドウ単位独立保持
- [x] **A4 印刷機能（選択項目のみ印刷）**
  - 印刷設定モーダル（縦/横切替・車両プロフィール・整備項目・過去履歴・設置電装品・ソフトウェアバージョン項目の個別選択／一括選択）
  - A4 用紙向け専用印刷レイアウト（タイトル右端への印刷日表示、ステータス残り日数/超過日数バッジ出力、車両プロフィールカスタム項目出力、ソフトウェアバージョン直前での改ページ、`@media print` / `@page { size: A4; }`）

## Step 5: アプリアイコン・PWA・起動スクリプト・総合検証
- [x] **アプリアイコン・PWA 構成**
  - `scripts/generate-icons.py` 作成（コンテナ内 Pillow 実行で `assets/` および `public/assets/` に `icon.png`（256×256）と `icon.ico`（マルチ解像度）を生成・配置）
  - `public/manifest.webmanifest`、`public/sw.js`、`public/offline.html` 作成、`src/client/main.tsx` にて Service Worker 登録
- [x] **OS 別ワンステップ起動・停止・更新スクリプト**
  - `public/starting.html`（起動中・更新中スプラッシュ画面、`no-cors` ヘルスチェックポーリング対応）
  - `start.bat` / `stop.bat` / `update.bat`（Windows、WSL keepalive・最大化起動・起動後更新チェック＆次回予約）
  - `start.command` / `stop.command` / `update.command` / `scripts/update-helper.sh`（macOS）
- [x] **総合検証（ローカル動作確認済み）**
  - コンテナ内（`builder` ステージ）での `format` / `typecheck` / `lint` / `format:check` / `test` / `build` 通過
  - `start.command` ダブルクリック起動・`127.0.0.1:3458` への遷移・実画面操作・A4 印刷確認
