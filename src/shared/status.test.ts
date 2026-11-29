import { describe, expect, it } from 'vitest';
import { addMonthsToIsoDate, computeItemStatus, diffIsoDays } from './status.js';
import type { AppSettings, MaintenanceItem, MaintenanceRecord } from './types.js';

const baseItem: MaintenanceItem = {
  id: 'item-1',
  vehicleId: 'veh-1',
  name: 'エンジンオイル',
  category: 'oil_fluid',
  oemSpec: '0W-18 / 4.2L',
  installedPart: 'モービル1 0W-18',
  intervalMonths: 6,
  intervalKm: 5000,
  archived: false,
  sortOrder: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const baseRecord: MaintenanceRecord = {
  id: 'rec-1',
  vehicleId: 'veh-1',
  itemId: 'item-1',
  performedAt: '2026-05-01',
  performer: 'shop',
  shopName: 'ディーラー',
  actionType: '交換',
  odometerKm: 10000,
  costYen: 8000,
  createdAt: '2026-05-01T10:00:00Z',
  updatedAt: '2026-05-01T10:00:00Z',
};

const settings: AppSettings = { dueSoonDays: 30, dueSoonKm: 500 };

describe('status date helpers', () => {
  it('adds months with end-of-month clamping including leap years', () => {
    expect(addMonthsToIsoDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsToIsoDate('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsToIsoDate('2026-05-15', 6)).toBe('2026-11-15');
  });

  it('computes day differences accurately', () => {
    expect(diffIsoDays('2026-11-01', '2026-11-01')).toBe(0);
    expect(diffIsoDays('2026-11-01', '2026-11-10')).toBe(9);
    expect(diffIsoDays('2026-11-10', '2026-11-01')).toBe(-9);
  });
});

describe('computeItemStatus', () => {
  it('returns ok when both date and odometer are comfortably within limits', () => {
    const res = computeItemStatus(baseItem, [baseRecord], 12000, settings, '2026-09-01');
    expect(res.status).toBe('ok');
    expect(res.nextDueDate).toBe('2026-11-01');
    expect(res.nextDueKm).toBe(15000);
    expect(res.daysRemaining).toBe(61);
    expect(res.kmRemaining).toBe(3000);
  });

  it('returns due_soon on exact boundary of dueSoonDays or dueSoonKm', () => {
    const byDay = computeItemStatus(baseItem, [baseRecord], 12000, settings, '2026-10-02');
    expect(byDay.daysRemaining).toBe(30);
    expect(byDay.status).toBe('due_soon');

    const byKm = computeItemStatus(baseItem, [baseRecord], 14500, settings, '2026-09-01');
    expect(byKm.kmRemaining).toBe(500);
    expect(byKm.status).toBe('due_soon');
  });

  it('returns overdue when date or odometer exceeds due threshold', () => {
    const overdueByDay = computeItemStatus(baseItem, [baseRecord], 12000, settings, '2026-11-02');
    expect(overdueByDay.daysRemaining).toBe(-1);
    expect(overdueByDay.status).toBe('overdue');

    const overdueByKm = computeItemStatus(baseItem, [baseRecord], 15001, settings, '2026-09-01');
    expect(overdueByKm.kmRemaining).toBe(-1);
    expect(overdueByKm.status).toBe('overdue');
  });

  it('returns unscheduled when there are no records and no manual due', () => {
    const res = computeItemStatus(baseItem, [], 12000, settings, '2026-09-01');
    expect(res.status).toBe('unscheduled');
    expect(res.latestRecord).toBeNull();
  });

  it('prioritizes archived status even if overdue', () => {
    const archivedItem: MaintenanceItem = { ...baseItem, archived: true };
    const res = computeItemStatus(archivedItem, [baseRecord], 20000, settings, '2027-01-01');
    expect(res.status).toBe('archived');
  });

  it('prefers manualNextDueDate and manualNextDueKm over calculated values', () => {
    const manualItem: MaintenanceItem = {
      ...baseItem,
      manualNextDueDate: '2026-12-20',
      manualNextDueKm: 18000,
    };
    const res = computeItemStatus(manualItem, [baseRecord], 12000, settings, '2026-11-01');
    expect(res.nextDueDate).toBe('2026-12-20');
    expect(res.nextDueKm).toBe(18000);
    expect(res.status).toBe('ok');
  });

  it('separates future planned records into upcomingRecord without treating as latestRecord', () => {
    const futureRecord: MaintenanceRecord = {
      ...baseRecord,
      id: 'rec-future',
      performedAt: '2026-12-10',
      partUsed: 'BLIZZAK VRX3',
    };
    const res = computeItemStatus(
      baseItem,
      [baseRecord, futureRecord],
      12000,
      settings,
      '2026-11-01',
    );
    expect(res.latestRecord?.id).toBe('rec-1');
    expect(res.upcomingRecord?.id).toBe('rec-future');
    expect(res.upcomingRecord?.partUsed).toBe('BLIZZAK VRX3');
  });

  it('uses vehicleFirstRegistrationDate as baseline when item has intervals but no records', () => {
    const res = computeItemStatus(baseItem, [], 3500, settings, '2026-05-15', '2025-12-05');
    expect(res.nextDueDate).toBe('2026-06-05');
    expect(res.nextDueKm).toBe(5000);
    expect(res.status).toBe('due_soon');
  });

  it('treats same-day record (performedAt === todayStr) as upcoming planned record', () => {
    const sameDayRecord: MaintenanceRecord = {
      ...baseRecord,
      id: 'rec-today',
      performedAt: '2026-11-01',
      partUsed: '予定オイル',
    };
    const res = computeItemStatus(
      baseItem,
      [baseRecord, sameDayRecord],
      12000,
      settings,
      '2026-11-01',
    );
    expect(res.latestRecord?.id).toBe('rec-1');
    expect(res.upcomingRecord?.id).toBe('rec-today');
  });

  it('ignores vehicleFirstRegistrationDate when useFirstRegistrationAsBaseline is false', () => {
    const noBaseItem: MaintenanceItem = {
      ...baseItem,
      useFirstRegistrationAsBaseline: false,
    };
    const res = computeItemStatus(noBaseItem, [], 3500, settings, '2026-05-15', '2025-12-05');
    expect(res.nextDueDate).toBeNull();
    expect(res.nextDueKm).toBeNull();
    expect(res.status).toBe('unscheduled');
  });

  it('tracks active_usage distance excluding unmounted storage periods for seasonal tires', () => {
    const tireItem: MaintenanceItem = {
      ...baseItem,
      id: 'winter-tire',
      name: '冬タイヤ',
      category: 'tire_wheel',
      intervalMonths: null,
      intervalKm: 5000,
      kmTrackingMode: 'active_usage',
    };
    const tireRecords: MaintenanceRecord[] = [
      {
        ...baseRecord,
        id: 't1',
        itemId: 'winter-tire',
        performedAt: '2025-12-01',
        actionType: '装着（使用開始）',
        odometerKm: 8000,
      },
      {
        ...baseRecord,
        id: 't2',
        itemId: 'winter-tire',
        performedAt: '2026-03-15',
        actionType: '取り外し（保管）',
        odometerKm: 11000,
      },
      // 夏の間に 7,000km 走ったあと、18,000km で再装着
      {
        ...baseRecord,
        id: 't3',
        itemId: 'winter-tire',
        performedAt: '2026-11-20',
        actionType: '装着（使用開始）',
        odometerKm: 18000,
      },
    ];
    // 現在 ODO 19,500km → 冬タイヤ実使用 = 3,000 + 1,500 = 4,500km → 残り 500km (due_soon)
    const res = computeItemStatus(tireItem, tireRecords, 19500, settings, '2026-12-01');
    expect(res.activeUsageKm).toBe(4500);
    expect(res.kmRemaining).toBe(500);
    expect(res.status).toBe('due_soon');
  });
});
