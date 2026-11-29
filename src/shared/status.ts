import { DEFAULT_SETTINGS, MAINTENANCE_CATEGORY_ORDER } from './presets.js';
import type {
  AppSettings,
  ComputedItemStatus,
  MaintenanceItem,
  MaintenanceRecord,
  MaintenanceStatus,
} from './types.js';

const MS_PER_DAY = 86_400_000;

/**
 * ローカルタイム基準で今日の日付を YYYY-MM-DD で返す。
 */
export function getTodayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * YYYY-MM-DD に月数を加算する（月末日は対象月の最終日にクランプ）。
 */
export function addMonthsToIsoDate(dateStr: string, months: number): string | null {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return null;

  const totalMonths = parts.year * 12 + (parts.month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const targetDay = Math.min(parts.day, maxDay);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/**
 * 2つの YYYY-MM-DD 日付の差分日数（toDate - fromDate）を返す。
 */
export function diffIsoDays(fromDateStr: string, toDateStr: string): number | null {
  const from = parseIsoDateParts(fromDateStr);
  const to = parseIsoDateParts(toDateStr);
  if (!from || !to) return null;

  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / MS_PER_DAY);
}

/**
 * 指定項目に紐づく最新の実績整備記録（todayStr 以前）を返す。
 */
export function getLatestRecordForItem(
  itemId: string,
  records: MaintenanceRecord[],
  todayStr: string = getTodayIsoDate(),
): MaintenanceRecord | null {
  const matching = records.filter((r) => r.itemId === itemId && r.performedAt < todayStr);
  if (matching.length === 0) return null;

  matching.sort((a, b) => {
    const dateCmp = b.performedAt.localeCompare(a.performedAt);
    if (dateCmp !== 0) return dateCmp;
    const odoA = a.odometerKm ?? -1;
    const odoB = b.odometerKm ?? -1;
    if (odoB !== odoA) return odoB - odoA;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return matching[0] ?? null;
}

/**
 * 指定項目に紐づく直近の未来予定記録（todayStr より後）を返す。
 */
export function getUpcomingRecordForItem(
  itemId: string,
  records: MaintenanceRecord[],
  todayStr: string = getTodayIsoDate(),
): MaintenanceRecord | null {
  const upcoming = records.filter((r) => r.itemId === itemId && r.performedAt >= todayStr);
  if (upcoming.length === 0) return null;

  upcoming.sort((a, b) => {
    const dateCmp = a.performedAt.localeCompare(b.performedAt);
    if (dateCmp !== 0) return dateCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  return upcoming[0] ?? null;
}

/**
 * 装着〜取り外し区間の実走行距離（active_usage モード用）を算出する。
 * 「交換」「ローテーション」等のリセット系記録から現在までの稼働距離と、累計稼働距離を返す。
 */
export function computeActiveUsageKm(
  itemId: string,
  records: MaintenanceRecord[],
  vehicleCurrentOdo?: number | null,
  todayStr: string = getTodayIsoDate(),
): { sinceLastResetKm: number | null; totalActiveKm: number | null } {
  const past = records
    .filter((r) => r.itemId === itemId && r.performedAt < todayStr && r.odometerKm != null)
    .sort((a, b) => {
      const cmp = a.performedAt.localeCompare(b.performedAt);
      if (cmp !== 0) return cmp;
      return a.createdAt.localeCompare(b.createdAt);
    });

  if (past.length === 0) return { sinceLastResetKm: null, totalActiveKm: null };

  let totalActiveKm = 0;
  let sinceLastResetKm = 0;
  let mountedAtOdo: number | null = null;

  for (const rec of past) {
    const odo = rec.odometerKm!;
    const action = rec.actionType;
    const isUnmount = action.includes('外') || action.includes('保管') || action.includes('休止');
    const isReset =
      action.includes('交換') || action.includes('ローテーション') || action.includes('新品');

    if (mountedAtOdo != null && odo >= mountedAtOdo) {
      const delta = odo - mountedAtOdo;
      totalActiveKm += delta;
      sinceLastResetKm += delta;
    }

    if (isReset) {
      sinceLastResetKm = 0;
    }

    mountedAtOdo = isUnmount ? null : odo;
  }

  if (mountedAtOdo != null && vehicleCurrentOdo != null && vehicleCurrentOdo >= mountedAtOdo) {
    const delta = vehicleCurrentOdo - mountedAtOdo;
    totalActiveKm += delta;
    sinceLastResetKm += delta;
  }

  return { sinceLastResetKm, totalActiveKm };
}

/**
 * 整備項目の次回予定日・次回予定 km・残日数・残 km・ステータスを自動算出する。
 */
export function computeItemStatus(
  item: MaintenanceItem,
  records: MaintenanceRecord[],
  vehicleCurrentOdo?: number | null,
  settings: AppSettings = DEFAULT_SETTINGS,
  todayStr: string = getTodayIsoDate(),
  vehicleFirstRegistrationDate?: string | null,
): ComputedItemStatus {
  const latestRecord = getLatestRecordForItem(item.id, records, todayStr);
  const upcomingRecord = getUpcomingRecordForItem(item.id, records, todayStr);
  const effectiveFirstReg =
    item.useFirstRegistrationAsBaseline !== false ? vehicleFirstRegistrationDate : null;

  let nextDueDate: string | null = item.manualNextDueDate ?? null;
  if (!nextDueDate && item.intervalMonths != null && item.intervalMonths > 0) {
    const baseDate = latestRecord?.performedAt ?? effectiveFirstReg ?? null;
    if (baseDate) {
      nextDueDate = addMonthsToIsoDate(baseDate, item.intervalMonths);
    }
  }
  if (!nextDueDate && upcomingRecord) {
    nextDueDate = upcomingRecord.performedAt;
  }

  let nextDueKm: number | null = item.manualNextDueKm ?? null;
  let activeUsageKm: number | null = null;
  let kmRemaining: number | null = null;

  if (item.kmTrackingMode === 'active_usage') {
    const usage = computeActiveUsageKm(item.id, records, vehicleCurrentOdo, todayStr);
    activeUsageKm = usage.sinceLastResetKm;
    if (nextDueKm != null && vehicleCurrentOdo != null) {
      kmRemaining = nextDueKm - vehicleCurrentOdo;
    } else if (item.intervalKm != null && item.intervalKm > 0 && usage.sinceLastResetKm != null) {
      kmRemaining = item.intervalKm - usage.sinceLastResetKm;
      if (vehicleCurrentOdo != null) {
        nextDueKm = vehicleCurrentOdo + kmRemaining;
      }
    }
  } else {
    if (nextDueKm == null && item.intervalKm != null && item.intervalKm > 0) {
      const baseKm =
        latestRecord?.odometerKm != null ? latestRecord.odometerKm : effectiveFirstReg ? 0 : null;
      if (baseKm != null) {
        nextDueKm = baseKm + item.intervalKm;
      }
    }
    kmRemaining =
      nextDueKm != null && vehicleCurrentOdo != null ? nextDueKm - vehicleCurrentOdo : null;
  }

  const daysRemaining = nextDueDate ? diffIsoDays(todayStr, nextDueDate) : null;

  let status: MaintenanceStatus;
  if (item.archived) {
    status = 'archived';
  } else if (daysRemaining == null && kmRemaining == null) {
    status = 'unscheduled';
  } else if (
    (daysRemaining != null && daysRemaining < 0) ||
    (kmRemaining != null && kmRemaining < 0)
  ) {
    status = 'overdue';
  } else if (
    (daysRemaining != null && daysRemaining <= settings.dueSoonDays) ||
    (kmRemaining != null && kmRemaining <= settings.dueSoonKm)
  ) {
    status = 'due_soon';
  } else {
    status = 'ok';
  }

  return {
    status,
    latestRecord,
    upcomingRecord,
    nextDueDate,
    nextDueKm,
    daysRemaining,
    kmRemaining,
    activeUsageKm,
  };
}

export type SortMode = 'due_asc' | 'last_or_planned_desc' | 'last_desc' | 'last_asc' | 'category';

function getUrgencyScore(c: ComputedItemStatus): number {
  if (c.status === 'archived') return 9_999_999;
  if (c.status === 'unscheduled') return 8_888_888;
  const dayScore = c.daysRemaining ?? 99999;
  const kmScore = c.kmRemaining != null ? c.kmRemaining / 30 : 99999;
  return Math.min(dayScore, kmScore);
}

/**
 * 整備項目と算出済みステータスのペアを比較する共通ソート比較関数。
 */
export function compareComputedItems(
  a: { item: MaintenanceItem; computed: ComputedItemStatus },
  b: { item: MaintenanceItem; computed: ComputedItemStatus },
  sortMode: SortMode,
): number {
  if (sortMode === 'due_asc') {
    const diff = getUrgencyScore(a.computed) - getUrgencyScore(b.computed);
    if (diff !== 0) return diff;
    return a.item.sortOrder - b.item.sortOrder;
  }
  if (sortMode === 'last_or_planned_desc') {
    const aHasUpcoming = Boolean(a.computed.upcomingRecord);
    const bHasUpcoming = Boolean(b.computed.upcomingRecord);
    if (aHasUpcoming !== bHasUpcoming) return aHasUpcoming ? -1 : 1;

    if (a.computed.upcomingRecord && b.computed.upcomingRecord) {
      const cmp = a.computed.upcomingRecord.performedAt.localeCompare(
        b.computed.upcomingRecord.performedAt,
      );
      if (cmp !== 0) return cmp;
    }

    const diff = getUrgencyScore(a.computed) - getUrgencyScore(b.computed);
    if (diff !== 0) return diff;
    return a.item.sortOrder - b.item.sortOrder;
  }
  if (sortMode === 'last_desc') {
    const da = a.computed.latestRecord?.performedAt ?? '';
    const db = b.computed.latestRecord?.performedAt ?? '';
    return db.localeCompare(da);
  }
  if (sortMode === 'last_asc') {
    const da = a.computed.latestRecord?.performedAt ?? '9999-99-99';
    const db = b.computed.latestRecord?.performedAt ?? '9999-99-99';
    return da.localeCompare(db);
  }
  const catA = MAINTENANCE_CATEGORY_ORDER.indexOf(a.item.category);
  const catB = MAINTENANCE_CATEGORY_ORDER.indexOf(b.item.category);
  if (catA !== catB) return catA - catB;
  return a.item.sortOrder - b.item.sortOrder;
}

/**
 * 整備項目配列を指定されたソートモードで並び替えて返す。
 */
export function sortMaintenanceItems(
  items: MaintenanceItem[],
  records: MaintenanceRecord[],
  vehicleCurrentOdo?: number | null,
  settings: AppSettings = DEFAULT_SETTINGS,
  sortMode: SortMode = 'due_asc',
  todayStr: string = getTodayIsoDate(),
  vehicleFirstRegistrationDate?: string | null,
): MaintenanceItem[] {
  return items
    .map((item) => ({
      item,
      computed: computeItemStatus(
        item,
        records,
        vehicleCurrentOdo,
        settings,
        todayStr,
        vehicleFirstRegistrationDate,
      ),
    }))
    .sort((a, b) => compareComputedItems(a, b, sortMode))
    .map((entry) => entry.item);
}
