import { DEFAULT_SETTINGS, MAINTENANCE_CATEGORY_LABELS } from './presets.js';
import { computeItemStatus, getTodayIsoDate } from './status.js';
import type {
  AppSettings,
  MaintenanceCategory,
  MaintenanceItem,
  MaintenanceRecord,
  PerformerType,
  VehicleProfile,
} from './types.js';

export const UTF8_BOM = '\uFEFF';

/**
 * バイト列を UTF-8（厳密判定）または Shift-JIS としてデコードする。
 */
export function decodeCsvBuffer(bytes: Uint8Array): {
  text: string;
  encoding: 'utf-8' | 'shift_jis';
} {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    return {
      text: decoder.decode(bytes.subarray(3)),
      encoding: 'utf-8',
    };
  }

  try {
    const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
    return {
      text: utf8Decoder.decode(bytes),
      encoding: 'utf-8',
    };
  } catch {
    const sjisDecoder = new TextDecoder('shift_jis');
    return {
      text: sjisDecoder.decode(bytes),
      encoding: 'shift_jis',
    };
  }
}

/**
 * RFC 4180 準拠の CSV テキストを 2 次元文字列配列にパースする。
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.startsWith(UTF8_BOM) ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === undefined) continue;

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => !(r.length === 1 && r[0]?.trim() === ''));
}

export interface ParsedCsvMaintenanceRow {
  lineNumber: number;
  itemName: string;
  category: MaintenanceCategory;
  oemSpec: string;
  installedPart: string;
  intervalMonths: number | null;
  intervalKm: number | null;
  performedAt: string | null;
  performer: PerformerType;
  shopName: string;
  actionType: string;
  partUsed: string;
  odometerKm: number | null;
  costYen: number | null;
  notes: string;
}

export interface ParseMaintenanceCsvResult {
  rows: ParsedCsvMaintenanceRow[];
  errors: string[];
}

const HEADER_ALIASES: Record<string, keyof ParsedCsvMaintenanceRow> = {
  項目名: 'itemName',
  整備項目: 'itemName',
  整備項目名: 'itemName',
  name: 'itemName',
  item: 'itemName',
  itemname: 'itemName',
  カテゴリ: 'category',
  カテゴリー: 'category',
  category: 'category',
  純正規格: 'oemSpec',
  規格: 'oemSpec',
  oemspec: 'oemSpec',
  oem_spec: 'oemSpec',
  現在装着型番: 'installedPart',
  装着型番: 'installedPart',
  installedpart: 'installedPart',
  installed_part: 'installedPart',
  '推奨周期(月)': 'intervalMonths',
  '周期(月)': 'intervalMonths',
  intervalmonths: 'intervalMonths',
  '推奨周期(km)': 'intervalKm',
  '周期(km)': 'intervalKm',
  intervalkm: 'intervalKm',
  実施日: 'performedAt',
  最終実施日: 'performedAt',
  performedat: 'performedAt',
  date: 'performedAt',
  実施区分: 'performer',
  区分: 'performer',
  performer: 'performer',
  店舗名: 'shopName',
  shopname: 'shopName',
  shop: 'shopName',
  作業内容: 'actionType',
  作業種別: 'actionType',
  actiontype: 'actionType',
  action: 'actionType',
  使用型番: 'partUsed',
  partused: 'partUsed',
  part: 'partUsed',
  走行距離: 'odometerKm',
  '走行距離(km)': 'odometerKm',
  odo: 'odometerKm',
  odometerkm: 'odometerKm',
  費用: 'costYen',
  '費用(円)': 'costYen',
  金額: 'costYen',
  costyen: 'costYen',
  cost: 'costYen',
  メモ: 'notes',
  備考: 'notes',
  notes: 'notes',
};

function normalizeCategory(raw: string): MaintenanceCategory {
  const trimmed = raw.trim();
  if (!trimmed) return 'other';

  const keys = Object.keys(MAINTENANCE_CATEGORY_LABELS) as MaintenanceCategory[];
  if (keys.includes(trimmed as MaintenanceCategory)) {
    return trimmed as MaintenanceCategory;
  }

  for (const key of keys) {
    if (MAINTENANCE_CATEGORY_LABELS[key] === trimmed) {
      return key;
    }
  }

  if (trimmed.includes('オイル') || trimmed.includes('液') || trimmed.includes('フルード')) {
    return 'oil_fluid';
  }
  if (trimmed.includes('タイヤ') || trimmed.includes('ホイール')) {
    return 'tire_wheel';
  }
  if (trimmed.includes('設置電装品') || trimmed.includes('ドラレコ') || trimmed.includes('ETC')) {
    return 'installed_equipment';
  }
  if (trimmed.includes('バッテリー') || trimmed.includes('電装') || trimmed.includes('ライト')) {
    return 'battery_electric';
  }
  if (
    trimmed.includes('フィルター') ||
    trimmed.includes('ワイパー') ||
    trimmed.includes('消耗品')
  ) {
    return 'filter_consumable';
  }
  if (
    trimmed.includes('ボディ') ||
    trimmed.includes('防錆') ||
    trimmed.includes('コーティング') ||
    trimmed.includes('撥水') ||
    trimmed.includes('ガラス') ||
    trimmed.includes('ミラー')
  ) {
    return 'body_coating';
  }
  if (trimmed.includes('点検') || trimmed.includes('車検')) {
    return 'inspection';
  }
  return 'other';
}

function normalizePerformer(raw: string): PerformerType {
  const lower = raw.trim().toLowerCase();
  if (lower === 'shop' || raw.includes('店舗') || raw.includes('ディーラー')) {
    return 'shop';
  }
  return 'self';
}

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.replace(/[,¥￥円kmKM\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function normalizeIsoDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(trimmed);
  if (!match) return null;
  const y = match[1]!;
  const m = String(Number(match[2])).padStart(2, '0');
  const d = String(Number(match[3])).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 整備項目・履歴の CSV テキストをパースして構造化データに変換する。
 */
export function parseMaintenanceCsv(rawText: string): ParseMaintenanceCsvResult {
  const grid = parseCsvRows(rawText);
  if (grid.length < 2) {
    return {
      rows: [],
      errors: ['ヘッダ行と1行以上のデータ行が必要です。'],
    };
  }

  const headerRow = grid[0]!;
  const colMapping = new Map<number, keyof ParsedCsvMaintenanceRow>();
  for (let colIdx = 0; colIdx < headerRow.length; colIdx += 1) {
    const rawHeader = (headerRow[colIdx] ?? '').trim();
    const normalized = rawHeader.toLowerCase().replace(/\s+/g, '');
    const mapped = HEADER_ALIASES[rawHeader] ?? HEADER_ALIASES[normalized];
    if (mapped) {
      colMapping.set(colIdx, mapped);
    }
  }

  const hasItemName = Array.from(colMapping.values()).includes('itemName');
  if (!hasItemName) {
    return {
      rows: [],
      errors: ['必須列「項目名」（または name）が見つかりません。'],
    };
  }

  const rows: ParsedCsvMaintenanceRow[] = [];
  const errors: string[] = [];

  for (let rowIdx = 1; rowIdx < grid.length; rowIdx += 1) {
    const cells = grid[rowIdx]!;
    const lineNumber = rowIdx + 1;

    const getVal = (field: keyof ParsedCsvMaintenanceRow): string => {
      for (const [colIdx, mappedField] of colMapping.entries()) {
        if (mappedField === field) {
          return (cells[colIdx] ?? '').trim();
        }
      }
      return '';
    };

    const itemName = getVal('itemName');
    if (!itemName) {
      errors.push(`${lineNumber}行目: 項目名が空のためスキップしました。`);
      continue;
    }

    const performedAtRaw = getVal('performedAt');
    const performedAt = normalizeIsoDate(performedAtRaw);
    if (performedAtRaw && !performedAt) {
      errors.push(
        `${lineNumber}行目: 実施日 "${performedAtRaw}" の形式が不正です（YYYY-MM-DD または YYYY/MM/DD）。`,
      );
      continue;
    }

    rows.push({
      lineNumber,
      itemName,
      category: normalizeCategory(getVal('category')),
      oemSpec: getVal('oemSpec'),
      installedPart: getVal('installedPart'),
      intervalMonths: parseOptionalNumber(getVal('intervalMonths')),
      intervalKm: parseOptionalNumber(getVal('intervalKm')),
      performedAt,
      performer: normalizePerformer(getVal('performer')),
      shopName: getVal('shopName'),
      actionType: getVal('actionType') || '実施',
      partUsed: getVal('partUsed'),
      odometerKm: parseOptionalNumber(getVal('odometerKm')),
      costYen: parseOptionalNumber(getVal('costYen')),
      notes: getVal('notes'),
    });
  }

  return { rows, errors };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvLine(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

/**
 * 整備項目一覧を UTF-8 BOM 付き CSV として出力する。
 */
export function exportItemsToCsv(
  items: MaintenanceItem[],
  records: MaintenanceRecord[],
  vehicle?: VehicleProfile,
  settings: AppSettings = DEFAULT_SETTINGS,
  todayStr: string = getTodayIsoDate(),
): string {
  const headers = [
    '車両名',
    '項目名',
    'カテゴリ',
    'ステータス',
    '純正規格',
    '現在の製品・型番',
    '推奨周期(月)',
    '推奨周期(km)',
    '最終実施日',
    '実施区分',
    '店舗名',
    '次回予定日',
    '次回予定(km)',
    'アーカイブ',
    'メモ',
  ];

  const lines = [toCsvLine(headers)];

  for (const item of items) {
    const computed = computeItemStatus(
      item,
      records,
      vehicle?.currentOdometerKm,
      settings,
      todayStr,
      vehicle?.firstRegistrationDate,
    );
    const performerLabel =
      computed.latestRecord == null
        ? ''
        : computed.latestRecord.performer === 'self'
          ? 'セルフ'
          : '店舗';

    lines.push(
      toCsvLine([
        vehicle?.name ?? '',
        item.name,
        MAINTENANCE_CATEGORY_LABELS[item.category],
        computed.status,
        item.oemSpec,
        item.installedPart,
        item.intervalMonths ?? '',
        item.intervalKm ?? '',
        computed.latestRecord?.performedAt ?? '',
        performerLabel,
        computed.latestRecord?.shopName ?? '',
        computed.nextDueDate ?? '',
        computed.nextDueKm ?? '',
        item.archived ? 'はい' : 'いいえ',
        item.notes ?? '',
      ]),
    );
  }

  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}

/**
 * 整備記録一覧を UTF-8 BOM 付き CSV として出力する。
 */
export function exportRecordsToCsv(records: MaintenanceRecord[], items: MaintenanceItem[]): string {
  const itemMap = new Map<string, MaintenanceItem>();
  for (const item of items) {
    itemMap.set(item.id, item);
  }

  const headers = [
    '実施日',
    '項目名',
    'カテゴリ',
    '実施区分',
    '店舗名',
    '作業内容',
    '使用型番',
    '走行距離(km)',
    '費用(円)',
    'メモ',
  ];

  const sorted = [...records].sort((a, b) => b.performedAt.localeCompare(a.performedAt));
  const lines = [toCsvLine(headers)];

  for (const rec of sorted) {
    const item = itemMap.get(rec.itemId);
    lines.push(
      toCsvLine([
        rec.performedAt,
        item?.name ?? '（不明な項目）',
        item ? MAINTENANCE_CATEGORY_LABELS[item.category] : '',
        rec.performer === 'self' ? 'セルフ' : '店舗',
        rec.shopName ?? '',
        rec.actionType,
        rec.partUsed ?? '',
        rec.odometerKm ?? '',
        rec.costYen ?? '',
        rec.notes ?? '',
      ]),
    );
  }

  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}
