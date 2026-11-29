import { describe, expect, it } from 'vitest';
import {
  computeCategoryExpenses,
  computeMonthlyExpenses,
  computeVehicleSummary,
} from './summary.js';
import type { MaintenanceItem, MaintenanceRecord } from './types.js';

const items: MaintenanceItem[] = [
  {
    id: 'i1',
    vehicleId: 'v1',
    name: 'エンジンオイル',
    category: 'oil_fluid',
    oemSpec: '0W-18',
    installedPart: '純正',
    intervalMonths: 6,
    intervalKm: 5000,
    archived: false,
    sortOrder: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'i2',
    vehicleId: 'v1',
    name: 'ワイパーゴム',
    category: 'filter_consumable',
    oemSpec: '650mm',
    installedPart: 'PIAA',
    intervalMonths: 12,
    archived: false,
    sortOrder: 2,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'i3',
    vehicleId: 'v1',
    name: '冬タイヤ',
    category: 'tire_wheel',
    oemSpec: '205/55R16',
    installedPart: 'VRX3',
    archived: true,
    sortOrder: 3,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const records: MaintenanceRecord[] = [
  {
    id: 'r1',
    vehicleId: 'v1',
    itemId: 'i1',
    performedAt: '2026-02-10',
    performer: 'shop',
    actionType: '交換',
    odometerKm: 10000,
    costYen: 7000,
    createdAt: '2026-02-10T00:00:00Z',
    updatedAt: '2026-02-10T00:00:00Z',
  },
  {
    id: 'r2',
    vehicleId: 'v1',
    itemId: 'i2',
    performedAt: '2026-02-15',
    performer: 'self',
    actionType: '交換',
    costYen: 2500,
    createdAt: '2026-02-15T00:00:00Z',
    updatedAt: '2026-02-15T00:00:00Z',
  },
  {
    id: 'r3',
    vehicleId: 'v1',
    itemId: 'i1',
    performedAt: '2025-08-01',
    performer: 'shop',
    actionType: '交換',
    costYen: 6500,
    createdAt: '2025-08-01T00:00:00Z',
    updatedAt: '2025-08-01T00:00:00Z',
  },
];

describe('summary', () => {
  it('computes vehicle KPI summary and annual expenses', () => {
    const summary = computeVehicleSummary(
      items,
      records,
      12000,
      { dueSoonDays: 30, dueSoonKm: 500 },
      '2026-08-15',
      2026,
    );

    expect(summary.totalActiveItems).toBe(2);
    expect(summary.archivedItems).toBe(1);
    expect(summary.overdueCount).toBe(1); // i1 due 2026-08-10
    expect(summary.okCount).toBe(1); // i2 due 2027-02-15
    expect(summary.annualCostTotal).toBe(9500);
    expect(summary.annualCostSelf).toBe(2500);
    expect(summary.annualCostShop).toBe(7000);
    expect(summary.annualRecordCount).toBe(2);
  });

  it('computes monthly expenses for target year', () => {
    const monthly = computeMonthlyExpenses(records, 2026);
    expect(monthly).toHaveLength(12);
    expect(monthly[1]).toEqual({
      month: 2,
      label: '2月',
      selfYen: 2500,
      shopYen: 7000,
      totalYen: 9500,
      count: 2,
    });
  });

  it('computes category expenses', () => {
    const byCat = computeCategoryExpenses(items, records, 2026);
    const oil = byCat.find((c) => c.category === 'oil_fluid');
    const filter = byCat.find((c) => c.category === 'filter_consumable');
    expect(oil?.shopYen).toBe(7000);
    expect(filter?.selfYen).toBe(2500);
  });
});
