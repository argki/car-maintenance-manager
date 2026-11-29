import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import type {
  InstalledEquipment,
  MaintenanceItem,
  MaintenanceRecord,
  MaintenanceStore,
  SystemVersionEntry,
  VehicleProfile,
} from '../shared/types.js';

let tmpDir: string;
let dataFile: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'car-maint-test-'));
  dataFile = path.join(tmpDir, 'maintenance.json');
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function jsonReq(
  app: ReturnType<typeof createApp>['app'],
  method: string,
  url: string,
  body?: unknown,
  headers?: Record<string, string>,
) {
  return app.request(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Hono API & LocalMaintenanceStore', () => {
  it('returns health check and initial empty store', async () => {
    const { app } = createApp({ dataFilePath: dataFile, serveClient: false });

    const healthRes = await app.request('/api/health');
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    const storeRes = await app.request('/api/store');
    expect(storeRes.status).toBe(200);
    const store = (await storeRes.json()) as MaintenanceStore;
    expect(store.version).toBe(1);
    expect(store.vehicles).toEqual([]);
    expect(store.settings).toEqual({ dueSoonDays: 30, dueSoonKm: 500 });
  });

  it('validates required vehicle fields and creates presets on vehicle creation', async () => {
    const { app } = createApp({ dataFilePath: dataFile, serveClient: false });

    const invalidRes = await jsonReq(app, 'POST', '/api/vehicles', {
      name: 'テスト車',
      makeModel: 'スバル',
      // 必須の型式指定番号・類別区分番号・車台番号が欠落
    });
    expect(invalidRes.status).toBe(400);

    const createRes = await jsonReq(app, 'POST', '/api/vehicles', {
      name: 'メインカー',
      makeModel: 'スバル レヴォーグ',
      modelCode: '4BA-VN5',
      typeDesignationNumber: '19876',
      classificationNumber: '1002',
      chassisNumber: 'VN5-012345',
      firstRegistrationYearMonth: '2023-04',
      currentOdometerKm: 12000,
      applyMaintenancePresets: true,
      applySystemVersionPresets: true,
    });
    expect(createRes.status).toBe(201);
    const vehicle = (await createRes.json()) as VehicleProfile;
    expect(vehicle.name).toBe('メインカー');

    const storeRes = await app.request('/api/store');
    const store = (await storeRes.json()) as MaintenanceStore;
    expect(store.items.length).toBeGreaterThanOrEqual(15);
    expect(store.systemVersions.length).toBeGreaterThanOrEqual(5);

    // 車両削除で関連データもカスケード削除されること
    const delRes = await jsonReq(app, 'DELETE', `/api/vehicles/${vehicle.id}`);
    expect(delRes.status).toBe(200);

    const afterStore = (await (await app.request('/api/store')).json()) as MaintenanceStore;
    expect(afterStore.vehicles).toHaveLength(0);
    expect(afterStore.items).toHaveLength(0);
    expect(afterStore.systemVersions).toHaveLength(0);
  });

  it('handles items, records with installedPart sync, equipments, and system versions', async () => {
    const { app, sse } = createApp({ dataFilePath: dataFile, serveClient: false });
    const receivedEvents: string[] = [];
    const unsubscribe = sse.subscribe((chunk) => receivedEvents.push(chunk));

    const vRes = await jsonReq(
      app,
      'POST',
      '/api/vehicles',
      {
        name: '愛車1',
        makeModel: 'トヨタ プリウス',
        typeDesignationNumber: '20456',
        classificationNumber: '0001',
        chassisNumber: 'ZVW60-000001',
        currentOdometerKm: 10000,
        applyMaintenancePresets: false,
      },
      { 'X-Client-Id': 'tab-1' },
    );
    const vehicle = (await vRes.json()) as VehicleProfile;

    const iRes = await jsonReq(app, 'POST', '/api/items', {
      vehicleId: vehicle.id,
      name: 'エンジンオイル',
      category: 'oil_fluid',
      oemSpec: '0W-18 / 4.2L',
      installedPart: '純正オイル',
      intervalMonths: 6,
      intervalKm: 5000,
    });
    expect(iRes.status).toBe(201);
    const item = (await iRes.json()) as MaintenanceItem;

    const rRes = await jsonReq(app, 'POST', '/api/records', {
      itemId: item.id,
      performedAt: '2026-10-01',
      performer: 'shop',
      shopName: 'ディーラー',
      actionType: '交換',
      partUsed: 'モービル1 0W-18',
      odometerKm: 11500,
      costYen: 8200,
      updateInstalledPart: true,
      updateVehicleOdometer: true,
    });
    expect(rRes.status).toBe(201);
    const record = (await rRes.json()) as MaintenanceRecord;
    expect(record.partUsed).toBe('モービル1 0W-18');

    const eqRes = await jsonReq(app, 'POST', '/api/equipments', {
      vehicleId: vehicle.id,
      category: 'etc',
      name: '純正 ETC2.0',
      etcType: 'ETC2.0',
      etcManagementNumber: '1234567890123456789',
      etcModelApprovalNumber: '12345',
    });
    expect(eqRes.status).toBe(201);
    const eq = (await eqRes.json()) as InstalledEquipment;
    expect(eq.etcManagementNumber).toBe('1234567890123456789');

    const svRes = await jsonReq(app, 'POST', '/api/system-versions', {
      vehicleId: vehicle.id,
      category: 'hd_map_eyesight',
      name: '3D高精度地図データ',
      currentVersion: '2026-Q3',
      updateMethod: 'ディーラー',
    });
    expect(svRes.status).toBe(201);
    const sv = (await svRes.json()) as SystemVersionEntry;
    expect(sv.currentVersion).toBe('2026-Q3');

    const store = (await (await app.request('/api/store')).json()) as MaintenanceStore;
    expect(store.items[0]?.installedPart).toBe('モービル1 0W-18');
    expect(store.vehicles[0]?.currentOdometerKm).toBe(11500);

    expect(receivedEvents.length).toBeGreaterThanOrEqual(1);
    expect(receivedEvents[0]).toContain('"clientId":"tab-1"');
    unsubscribe();
  });

  it('updates settings, imports CSV (Shift-JIS & UTF-8), and exports/imports JSON', async () => {
    const { app } = createApp({ dataFilePath: dataFile, serveClient: false });

    const badSettings = await jsonReq(app, 'PUT', '/api/settings', { dueSoonDays: -1 });
    expect(badSettings.status).toBe(400);

    const okSettings = await jsonReq(app, 'PUT', '/api/settings', {
      dueSoonDays: 45,
      dueSoonKm: 1000,
    });
    expect(okSettings.status).toBe(200);
    expect(await okSettings.json()).toEqual({ dueSoonDays: 45, dueSoonKm: 1000 });

    const vRes = await jsonReq(app, 'POST', '/api/vehicles', {
      name: 'CSV車',
      makeModel: 'ホンダ ヴェゼル',
      typeDesignationNumber: '11111',
      classificationNumber: '0002',
      chassisNumber: 'RV5-000100',
      applyMaintenancePresets: false,
    });
    const vehicle = (await vRes.json()) as VehicleProfile;

    // Shift-JIS CSV: "項目名,実施日\n日,2026-05-01"
    const sjisBytes = new Uint8Array([
      0x8d,
      0x80,
      0x96,
      0xda,
      0x96,
      0xbc,
      0x2c, // 項目名,
      0x8e,
      0xc0,
      0x8e,
      0x7b,
      0x93,
      0xfa,
      0x0a, // 実施日\n
      0x8e,
      0xd4,
      0x2c, // 車,
      ...Buffer.from('2026-05-01', 'ascii'),
    ]);
    const csvRes = await jsonReq(app, 'POST', '/api/import-csv', {
      vehicleId: vehicle.id,
      bytesBase64: Buffer.from(sjisBytes).toString('base64'),
    });
    expect(csvRes.status).toBe(200);
    const csvResult = (await csvRes.json()) as {
      createdItems: number;
      createdRecords: number;
      encoding: string;
    };
    expect(csvResult.encoding).toBe('shift_jis');
    expect(csvResult.createdItems).toBe(1);
    expect(csvResult.createdRecords).toBe(1);

    // JSON Export / Import
    const exportRes = await app.request('/api/export');
    expect(exportRes.status).toBe(200);
    const exported = (await exportRes.json()) as MaintenanceStore;
    expect(exported.items[0]?.name).toBe('車');

    const badImport = await jsonReq(app, 'POST', '/api/import', { version: 999 });
    expect(badImport.status).toBe(400);

    const okImport = await jsonReq(app, 'POST', '/api/import', exported);
    expect(okImport.status).toBe(200);
  });

  it('handles future planned records and auto-transitions plannedPart to installedPart on completion', async () => {
    const { app } = createApp({ dataFilePath: dataFile, serveClient: false });
    const vRes = await jsonReq(app, 'POST', '/api/vehicles', {
      name: '冬タイヤテスト車',
      makeModel: 'スバル クロストレック',
      typeDesignationNumber: '21043',
      classificationNumber: '5005',
      chassisNumber: 'GUF-021949',
      applyMaintenancePresets: false,
    });
    const vehicle = (await vRes.json()) as VehicleProfile;

    const iRes = await jsonReq(app, 'POST', '/api/items', {
      vehicleId: vehicle.id,
      name: '冬タイヤ',
      category: 'tire_wheel',
      oemSpec: '225/55R18',
      installedPart: '',
    });
    const item = (await iRes.json()) as MaintenanceItem;

    // 未来日付の記録 → installedPart ではなく plannedPart に反映される
    const futureRes = await jsonReq(app, 'POST', '/api/records', {
      itemId: item.id,
      performedAt: '2099-12-15',
      performer: 'shop',
      shopName: 'タイヤ館',
      actionType: '装着予定',
      partUsed: 'BLIZZAK VRX3',
      partsCostYen: 120000,
      laborCostYen: 8000,
      updateInstalledPart: true,
    });
    expect(futureRes.status).toBe(201);
    const futureRecord = (await futureRes.json()) as MaintenanceRecord;
    expect(futureRecord.costYen).toBe(128000);

    let store = (await (await app.request('/api/store')).json()) as MaintenanceStore;
    expect(store.items[0]?.installedPart).toBe('');
    expect(store.items[0]?.plannedPart).toBe('BLIZZAK VRX3');

    // 今日以前の日付で記録を確定すると installedPart へ移り plannedPart は自動クリアされる
    const doneRes = await jsonReq(app, 'PATCH', `/api/records/${futureRecord.id}`, {
      performedAt: '2025-12-01',
      updateInstalledPart: true,
    });
    expect(doneRes.status).toBe(200);

    store = (await (await app.request('/api/store')).json()) as MaintenanceStore;
    expect(store.items[0]?.installedPart).toBe('BLIZZAK VRX3');
    expect(store.items[0]?.plannedPart).toBeUndefined();
  });
});
