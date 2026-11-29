---
name: car-domain-dev
description: >-
  Use this skill when designing or implementing core application features for the
  car maintenance manager: vehicle profiles, maintenance items (OEM spec & installed
  part), maintenance records (self/shop), status auto-detection, history timeline,
  narrow-window responsive UI, or CSV/JSON import-export.
---

# Car Maintenance Domain & Feature Development

[要件定義書](../../../docs/requirements.md) および [アーキテクチャ設計書](../../../docs/architecture.md) に基づき、愛車整備状態管理のコア機能と UI を実装・検証するための手順。

## 1. ドメインモデル設計指針

1. **複数車両管理と初期プリセット**:
   - `VehicleProfile` ごとに整備項目（`MaintenanceItem`）と履歴（`MaintenanceRecord`）を管理する。
   - 標準プリセット（エンジンオイル、オイルフィルタ、タイヤ、ホイール、ウォッシャー液、アンダーコーティング、12ヶ月点検、24ヶ月点検/車検、ワイパーゴム）を備え、ユーザー独自の項目も自由に追加できる。
2. **純正規格と装着型番**:
   - `oemSpec`（例: `0W-18 / 4.2L`, `205/55R16 / 前240kPa・後230kPa`）と `installedPart`（現在装着中の型番・銘柄）を項目ごとに保持し、記録登録時に装着型番を連動更新できるようにする。
3. **実施区分（セルフ / 店舗）とステータス自動判定**:
   - `PerformerType`: `'self'`（セルフ/DIY）または `'shop'`（店舗＋店舗名）。
   - `MaintenanceStatus`: 最新実施日・推奨周期（月数 / km）・車両の現在 ODO・手動予定日から `'ok' | 'due_soon' | 'overdue' | 'unscheduled' | 'archived'` を自動算出する。
   - `'due_soon'` は青系ハイライト＋残り日数/距離バッジ、`'archived'` は赤色を使わず落ち着いたグレー系ミュート表示とする。
4. **和暦補助表示**:
   - 内部データは西暦（`YYYY-MM-DD`）で保持し、表示時に和暦（例: `2026 (R8)`）を補助表示する。

## 2. UI / レイアウト指針

1. **狭幅ウィンドウ（1100px 以下）対応**:
   - `1100px` 以下ではテーブル列を非表示にし、折り返し崩れのないコンパクトカードリスト（`.card-list-narrow`）へ切り替える。
2. **操作導線と初期折りたたみ**:
   - 「＋ 整備項目を追加」「＋ メンテ記録を登録」ボタンは一覧表の直上（ツールバー内）に配置する。
   - サマリー（KPI・グラフ）および「車両管理・データ移行・設定」パネルは初期状態で折りたたみとする。
3. **保護と同期**:
   - Undo / Redo（`Ctrl+Z` / `Ctrl+Y`・`Cmd+Z` / `Cmd+Shift+Z`）、`Esc` クローズ、IME 変換中（`isComposing`）保護、SSE 複数タブ同期（編集中フォーム保護・ウィンドウ独立状態）を実装する。

## 3. CSV / JSON 入出力

- CSV 読み込み時は UTF-8（厳密判定）と Shift-JIS を自動判別してデコードし、エクスポート時は UTF-8 BOM 付き CSV を出力する。
- ドメインロジック・ステータス判定・CSV パーサは `src/shared/` に分離し、Vitest 単体テストで境界値を検証する。
