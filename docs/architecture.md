# 愛車整備状態管理アプリ アーキテクチャ設計書

## 1. 技術スタック

| レイヤー | 採用技術 | 選定理由 |
| :--- | :--- | :--- |
| **言語** | TypeScript (strict) | 静的型付けにより AI 親和性・保守性・リファクタリング耐性が高い |
| **フロントエンド** | React + Vite | エコシステムが最大級で長期保守・情報収集が容易 |
| **グラフ描画** | Recharts | React コンポーネントとして費用推移・内訳グラフを宣言的に構築可能 |
| **アイコン** | Lucide React | 軽量・統一感のある SVG アイコン群 |
| **ローカル API** | Hono (`@hono/node-server`) | 軽量・高速・TypeScript ファースト。API とビルド済み静的ファイル配信・SSE を 1 プロセスで完結可能 |
| **データ永続化** | ローカル JSON ファイル (`/app/data/maintenance.json`) | ネイティブバイナリ依存がなく、Win/Mac Docker 環境で確実に動作しバックアップも容易 |
| **テスト / 品質** | Vitest + ESLint + Prettier + `tsc` | 高速な単体テストと厳格な静的解析をコンテナ内 `builder` ステージで完結 |
| **コンテナ** | Docker / Docker Compose (`node:26-alpine`) | ホスト OS に Node.js や依存パッケージをインストールせず環境を清潔に保つ |

---

## 2. ディレクトリ構成

```text
.
├── .agents/skills/          # 開発用エージェントスキル
├── .github/
│   ├── dependabot.yml       # 依存パッケージ・Docker イメージ・Actions 自動更新
│   ├── rulesets/            # main ブランチ保護ルール定義
│   └── workflows/           # CI (typecheck/lint/test/build) & Dependabot auto-merge
├── assets/                  # アプリアイコン原本・生成物 (icon.png, icon.ico)
├── data/                    # ホスト側永続データマウント領域（実データは gitignore）
├── docs/                    # 要件定義・設計・タスクリスト
├── public/                  # 静的配信アセット（manifest.webmanifest, starting.html, offline.html, sw.js, assets/）
├── scripts/                 # 更新ヘルパー・アイコン生成スクリプト
├── src/
│   ├── shared/              # フロント・バック共通の型定義・ドメインロジック（ステータス判定・推奨目安算出・和暦変換・集計・CSV）
│   ├── server/              # Hono ローカル API サーバー・JSON 永続化ストア・SSE
│   └── client/              # React + Vite フロントエンド UI
├── compose.yaml             # ローカル起動用 Compose 定義（127.0.0.1:3458）
├── Dockerfile               # マルチステージビルド定義（builder / runner）
├── GEMINI.md                # 開発エージェントルール
└── package.json
```

---

## 3. データモデル設計（`src/shared/types.ts`）

```typescript
export type MaintenanceCategory =
  | 'oil_fluid'           // オイル・油脂・液類
  | 'tire_wheel'          // タイヤ・ホイール（夏・冬・ホイール）
  | 'battery_electric'    // バッテリー・電装・ライト類
  | 'installed_equipment' // 設置電装品メンテナンス（ドラレコSD・地図更新等）
  | 'filter_consumable'   // フィルター・ワイパー・消耗品
  | 'body_coating'        // ボディ・ガラス・防錆
  | 'inspection'          // 法令・定期点検（12ヶ月点検・車検等）
  | 'other';              // その他カスタム

export type PerformerType = 'self' | 'shop';

export type MaintenanceStatus =
  | 'ok'             // 正常（期間・距離内）
  | 'due_soon'       // まもなく時期（青系ハイライト）
  | 'overdue'        // 期限超過（要対応・アンバー系）
  | 'unscheduled'    // 未実施または周期設定なし
  | 'archived';      // アーカイブ・管理対象外（グレー系ミュート表示）

export interface VehicleCustomField {
  id: string;
  label: string;                       // 例: "アプライドモデル", "外装色コード"
  value: string;                       // 例: "GUFC5DW（C型）", "K1X（クリスタルホワイト・パール）"
}

export interface VehicleProfile {
  id: string;
  name: string;                        // 統合車両名（メーカー・車種）例: "スバル クロストレック (S:HEV)"
  makeModel: string;                   // 後方互換用フィールド（通常は name と同値）
  modelCode?: string;                  // 型式 例: "5AA-GUF"
  typeDesignationNumber: string;       // 型式指定番号（必須）
  classificationNumber: string;        // 類別区分番号（必須）
  chassisNumber: string;               // 車台番号（必須・同車種識別用）
  firstRegistrationDate?: string;      // 初度登録年月日 (YYYY-MM-DD)
  firstRegistrationYearMonth?: string; // 初度登録年月 (YYYY-MM)
  plateNumber?: string;                // ナンバー
  currentOdometerKm?: number;          // 現在の総走行距離
  odometerUpdatedAt?: string;          // ODO 更新日 (YYYY-MM-DD)
  inspectionDueDate?: string;          // 車検満了日 (YYYY-MM-DD)
  customFields?: VehicleCustomField[]; // アプライドモデル・コーションプレート等の自由追加項目
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceItem {
  id: string;
  vehicleId: string;
  name: string;
  category: MaintenanceCategory;
  oemSpec: string;                     // 純正規格 (OEM)
  installedPart: string;               // 現在の製品・型番（市販同等品の併記可）
  plannedPart?: string;                // 次回の予定製品・型番
  intervalMonths?: number | null;      // 推奨周期（月数）
  intervalKm?: number | null;          // 推奨周期（走行距離 km）
  kmTrackingMode?: 'vehicle_odo' | 'active_usage'; // 車両ODO連動 or 季節部品等の別カウント/手動管理
  manualNextDueDate?: string | null;   // 手動で指定する推奨目安日 (YYYY-MM-DD)
  manualNextDueKm?: number | null;     // 手動で指定する推奨目安走行距離
  useFirstRegistrationAsBaseline?: boolean; // 履歴未登録時に初度登録年月日から起算するか
  archived: boolean;
  notes?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  itemId: string;
  performedAt: string;                 // 実施日または予定日 (YYYY-MM-DD)
  performer: PerformerType;            // 'self' | 'shop'
  shopName?: string;
  actionType: string;                  // "交換", "補充", "点検", "施工", "ローテーション" 等
  partUsed?: string;
  odometerKm?: number | null;
  partsCostYen?: number | null;        // 部品代
  laborCostYen?: number | null;        // 工賃
  costYen?: number | null;             // 合計費用（部品代＋工賃または直接入力）
  notes?: string;
  createdAt: string;
  updatedAt: string;
}
```

その他の主要エンティティ：
- `InstalledEquipment`: ドライブレコーダー（microSD 管理）・ETC/ETC2.0（19桁車載器管理番号等）・レーダー探知機・デジタルインナーミラー・ナビ・カメラ・電源系等の設置電装品台帳。
- `SystemVersionEntry`: ソフトウェアバージョン管理（`category`, `name`, `currentVersion`, `previousVersion`, `updatedDate`, `performer`, `shopName`, `updateMethod`, `costYen`, `menuPathHint`, `notes`）。標準カテゴリ選択時は `name` を自動設定し、`custom` カテゴリ時のみ自由入力とする。
- `VehicleCustomizationSetting`: 車両カスタマイズ設定（`category`, `name`, `description`, `availableOptions`, `defaultValue`, `currentValue`, `scope`: `'cid' | 'dealer' | 'both'`, `notes`）。
- `AppSettings`: `dueSoonDays`（デフォルト 30日）、`dueSoonKm`（デフォルト 500km）。

### 永続化・安全性方針
- コンテナ内 `/app/data/maintenance.json`（ホスト側 `./data/maintenance.json` にバインドマウント）へ保存する。
- 書き込み時は一時ファイル（`maintenance.json.tmp`）へ出力後にリネームし、書き込み途中の破損を防ぐ。

---

## 4. ドメイン・UI・印刷設計の原則

1. **ドメインロジックの完全分離（`src/shared/`）**:
   - ステータス判定（過去実績と未来日付の「予定あり」分離、`kmTrackingMode` 考慮、初度登録起算、推奨目安算出）、ソート順（「直近予定・推奨目安が近い順」での未設定項目下位配置）、和暦変換、費用集計、CSV パース/出力はすべて `src/shared/` に配置し、Vitest 単体テストで境界値を保証する。
2. **一貫した UI 操作導線**:
   - サマリー・グラフ・管理パネルは初期折りたたみとし、一覧を画面主役にする。
   - 一覧上のボタンは折り返しを禁止（`.btn { white-space: nowrap; flex-shrink: 0; }`）し、一覧右上の「＋ 〇〇を追加」を青色プライマリボタン、各行の「編集」からモーダルを開き、削除は編集モーダル内の確認ダイアログへ統一する。
   - 店舗名や使用型番は過去履歴から `datalist` で補完できるようにし、入力負荷を下げる。
3. **A4 印刷レイアウト（`@media print`）**:
   - タイトル右端に印刷日（`formatDateWithWareki(getTodayIsoDate())`）を出力し、ステータスバッジ（残り日数/超過日数/予定あり）も一覧と同等に印刷する。
   - 車両プロフィールのカスタム項目も表形式で出力し、ソフトウェアバージョンセクションの直前で改ページ（`break-before: page`）を行う。

---

## 5. ローカル API 設計（`src/server/app.ts`）

| Method | Path | 概要 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | 起動確認用ヘルスチェック（`{ ok: true }`、`Access-Control-Allow-Origin: *` 付与） |
| `GET` | `/api/store` | 全車両・全項目・全履歴・電装品・ソフトウェアバージョン・カスタマイズ・設定の取得 |
| `POST` / `PATCH` / `DELETE` | `/api/vehicles`, `/api/vehicles/:id` | 車両の追加（カスタム項目・プリセット生成オプション付き）・更新・削除 |
| `POST` / `PATCH` / `DELETE` | `/api/items`, `/api/items/:id` | 整備項目の追加・更新・削除 |
| `POST` / `PATCH` / `DELETE` | `/api/records`, `/api/records/:id` | 整備記録・予定の追加・更新・削除 |
| `POST` / `PATCH` / `DELETE` | `/api/equipments`, `/api/equipments/:id` | 設置電装品の追加・更新・削除 |
| `POST` / `PATCH` / `DELETE` | `/api/system-versions`, `/api/system-versions/:id` | ソフトウェアバージョンの追加・更新・削除 |
| `POST` / `PATCH` / `DELETE` | `/api/customizations`, `/api/customizations/:id` | 車両カスタマイズ設定の追加・更新・削除 |
| `PUT` | `/api/settings` | 通知しきい値（`dueSoonDays`, `dueSoonKm`）更新 |
| `POST` | `/api/import-csv` | CSV データのインポート |
| `GET` / `POST` | `/api/export`, `/api/import` | JSON バックアップ出力・復元 |
| `GET` | `/api/events` | SSE リアルタイム同期（`X-Client-Id` 識別・ハートビート付き） |

---

## 6. セキュリティ・開発・検証運用方針

- ポートバインドは `127.0.0.1:3458:3458` に限定し、LAN 内他端末からのアクセスを遮断する。
- 外部 API 通信やテレメトリ送信は一切行わない。
- 本番コンテナ（`runner` ステージ）は `pnpm install --prod` のみを含み軽量化する。型チェック・Lint・フォーマット・単体テスト・ビルドは開発用 `builder` ステージで実行する：
  ```bash
  docker build --target builder -t car-maint-dev . && docker run --rm -v "$(pwd):/app" -v /app/node_modules car-maint-dev sh -c "pnpm format && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build"
  ```
