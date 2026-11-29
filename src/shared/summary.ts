import {
  DEFAULT_SETTINGS,
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_CATEGORY_ORDER,
} from './presets.js';
import { computeItemStatus, getTodayIsoDate } from './status.js';
import type {
  AppSettings,
  MaintenanceCategory,
  MaintenanceItem,
  MaintenanceRecord,
} from './types.js';

export interface VehicleSummary {
  totalActiveItems: number;
  archivedItems: number;
  okCount: number;
  dueSoonCount: number;
  overdueCount: number;
  unscheduledCount: number;
  annualCostTotal: number;
  annualCostSelf: number;
  annualCostShop: number;
  annualRecordCount: number;
  targetYear: number;
}

export interface MonthlyExpenseEntry {
  month: number;
  label: string;
  selfYen: number;
  shopYen: number;
  totalYen: number;
  count: number;
}

export interface CategoryExpenseEntry {
  category: MaintenanceCategory;
  label: string;
  selfYen: number;
  shopYen: number;
  totalYen: number;
  count: number;
}

function extractYear(dateStr: string): number | null {
  const match = /^(\d{4})-/.exec(dateStr.trim());
  return match ? Number(match[1]) : null;
}

function extractMonth(dateStr: string): number | null {
  const match = /^\d{4}-(\d{2})-/.exec(dateStr.trim());
  if (!match) return null;
  const m = Number(match[1]);
  return m >= 1 && m <= 12 ? m : null;
}

/**
 * 車両単位の KPI サマリーを算出する。
 */
export function computeVehicleSummary(
  items: MaintenanceItem[],
  records: MaintenanceRecord[],
  vehicleCurrentOdo?: number | null,
  settings: AppSettings = DEFAULT_SETTINGS,
  todayStr: string = getTodayIsoDate(),
  targetYear: number = Number(todayStr.slice(0, 4)),
  vehicleFirstRegistrationDate?: string | null,
): VehicleSummary {
  let totalActiveItems = 0;
  let archivedItems = 0;
  let okCount = 0;
  let dueSoonCount = 0;
  let overdueCount = 0;
  let unscheduledCount = 0;

  for (const item of items) {
    const computed = computeItemStatus(
      item,
      records,
      vehicleCurrentOdo,
      settings,
      todayStr,
      vehicleFirstRegistrationDate,
    );
    if (computed.status === 'archived') {
      archivedItems += 1;
    } else {
      totalActiveItems += 1;
      if (computed.status === 'ok') okCount += 1;
      else if (computed.status === 'due_soon') dueSoonCount += 1;
      else if (computed.status === 'overdue') overdueCount += 1;
      else unscheduledCount += 1;
    }
  }

  let annualCostTotal = 0;
  let annualCostSelf = 0;
  let annualCostShop = 0;
  let annualRecordCount = 0;

  for (const rec of records) {
    if (rec.performedAt >= todayStr) continue;
    if (extractYear(rec.performedAt) !== targetYear) continue;
    annualRecordCount += 1;
    const cost = rec.costYen ?? 0;
    annualCostTotal += cost;
    if (rec.performer === 'self') annualCostSelf += cost;
    else annualCostShop += cost;
  }

  return {
    totalActiveItems,
    archivedItems,
    okCount,
    dueSoonCount,
    overdueCount,
    unscheduledCount,
    annualCostTotal,
    annualCostSelf,
    annualCostShop,
    annualRecordCount,
    targetYear,
  };
}

/**
 * 指定年の月別（1〜12月）整備費用・実施回数を集計する。
 */
export function computeMonthlyExpenses(
  records: MaintenanceRecord[],
  targetYear: number,
  todayStr: string = getTodayIsoDate(),
): MonthlyExpenseEntry[] {
  const buckets: MonthlyExpenseEntry[] = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    label: `${idx + 1}月`,
    selfYen: 0,
    shopYen: 0,
    totalYen: 0,
    count: 0,
  }));

  for (const rec of records) {
    if (rec.performedAt >= todayStr) continue;
    if (extractYear(rec.performedAt) !== targetYear) continue;
    const month = extractMonth(rec.performedAt);
    if (!month) continue;
    const bucket = buckets[month - 1];
    if (!bucket) continue;

    const cost = rec.costYen ?? 0;
    bucket.count += 1;
    bucket.totalYen += cost;
    if (rec.performer === 'self') bucket.selfYen += cost;
    else bucket.shopYen += cost;
  }

  return buckets;
}

/**
 * カテゴリ別の整備費用・実施回数を集計する（年指定がなければ全期間）。
 */
export function computeCategoryExpenses(
  items: MaintenanceItem[],
  records: MaintenanceRecord[],
  targetYear?: number,
  todayStr: string = getTodayIsoDate(),
): CategoryExpenseEntry[] {
  const itemCategoryMap = new Map<string, MaintenanceCategory>();
  for (const item of items) {
    itemCategoryMap.set(item.id, item.category);
  }

  const map = new Map<MaintenanceCategory, CategoryExpenseEntry>();
  for (const cat of MAINTENANCE_CATEGORY_ORDER) {
    map.set(cat, {
      category: cat,
      label: MAINTENANCE_CATEGORY_LABELS[cat],
      selfYen: 0,
      shopYen: 0,
      totalYen: 0,
      count: 0,
    });
  }

  for (const rec of records) {
    if (rec.performedAt >= todayStr) continue;
    if (targetYear != null && extractYear(rec.performedAt) !== targetYear) continue;
    const cat = itemCategoryMap.get(rec.itemId) ?? 'other';
    const entry = map.get(cat);
    if (!entry) continue;

    const cost = rec.costYen ?? 0;
    entry.count += 1;
    entry.totalYen += cost;
    if (rec.performer === 'self') entry.selfYen += cost;
    else entry.shopYen += cost;
  }

  return MAINTENANCE_CATEGORY_ORDER.map((cat) => map.get(cat)!);
}
