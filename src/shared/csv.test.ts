import { describe, expect, it } from 'vitest';
import {
  UTF8_BOM,
  decodeCsvBuffer,
  exportItemsToCsv,
  exportRecordsToCsv,
  parseCsvRows,
  parseMaintenanceCsv,
} from './csv.js';
import type { MaintenanceItem, MaintenanceRecord, VehicleProfile } from './types.js';

describe('csv decode & parser', () => {
  it('decodes UTF-8 with BOM and Shift-JIS fallback', () => {
    const utf8Text = '項目名,実施日\nエンジンオイル,2026-05-01';
    const utf8Bytes = new TextEncoder().encode(utf8Text);
    const bomBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8Bytes]);

    const decodedUtf8 = decodeCsvBuffer(bomBytes);
    expect(decodedUtf8.encoding).toBe('utf-8');
    expect(decodedUtf8.text).toBe(utf8Text);

    // "項目名" in Shift-JIS: 0x8D 0x80 0x96 0xDA 0x96 0xBC
    const sjisBytes = new Uint8Array([0x8d, 0x80, 0x96, 0xda, 0x96, 0xbc]);
    const decodedSjis = decodeCsvBuffer(sjisBytes);
    expect(decodedSjis.encoding).toBe('shift_jis');
    expect(decodedSjis.text).toBe('項目名');
  });

  it('parses RFC 4180 CSV rows with quotes, escaped quotes, and embedded newlines', () => {
    const csv = 'a,b,c\r\n"hello, world","line1\nline2","quote ""here"""\r\n';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['hello, world', 'line1\nline2', 'quote "here"'],
    ]);
  });

  it('parses maintenance CSV with Japanese headers and normalizes values', () => {
    const csv = [
      '項目名,カテゴリ,純正規格,実施日,実施区分,店舗名,走行距離,費用,メモ',
      'エンジンオイル,油脂・液類,0W-18,2026/05/01,店舗,ディーラー,"12,345","¥8,500",問題なし',
      'ワイパーゴム,フィルター・ワイパー・消耗品,650mm,2026-06-10,セルフ,,13000,1500,DIY交換',
    ].join('\n');

    const result = parseMaintenanceCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      itemName: 'エンジンオイル',
      category: 'oil_fluid',
      oemSpec: '0W-18',
      performedAt: '2026-05-01',
      performer: 'shop',
      shopName: 'ディーラー',
      odometerKm: 12345,
      costYen: 8500,
    });
    expect(result.rows[1]).toMatchObject({
      itemName: 'ワイパーゴム',
      category: 'filter_consumable',
      performer: 'self',
      odometerKm: 13000,
      costYen: 1500,
    });
  });

  it('exports items and records with UTF-8 BOM', () => {
    const vehicle: VehicleProfile = {
      id: 'v1',
      name: 'メインカー',
      makeModel: 'スバル レヴォーグ',
      typeDesignationNumber: '12345',
      classificationNumber: '0001',
      chassisNumber: 'VN5-000001',
      currentOdometerKm: 15000,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const items: MaintenanceItem[] = [
      {
        id: 'i1',
        vehicleId: 'v1',
        name: 'エンジンオイル',
        category: 'oil_fluid',
        oemSpec: '0W-20, 4.5L',
        installedPart: '純正オイル',
        intervalMonths: 6,
        intervalKm: 5000,
        archived: false,
        sortOrder: 1,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];
    const records: MaintenanceRecord[] = [
      {
        id: 'r1',
        vehicleId: 'v1',
        itemId: 'i1',
        performedAt: '2026-05-01',
        performer: 'shop',
        shopName: 'スバル',
        actionType: '交換',
        partUsed: '純正',
        odometerKm: 12000,
        costYen: 7000,
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
    ];

    const itemsCsv = exportItemsToCsv(items, records, vehicle, undefined, '2026-08-01');
    expect(itemsCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(itemsCsv).toContain('"0W-20, 4.5L"');
    expect(itemsCsv).toContain('2026-11-01');

    const recordsCsv = exportRecordsToCsv(records, items);
    expect(recordsCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(recordsCsv).toContain('エンジンオイル');
    expect(recordsCsv).toContain('店舗');
  });
});
