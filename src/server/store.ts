import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_SETTINGS,
  MAINTENANCE_ITEM_PRESETS,
  SYSTEM_VERSION_PRESETS,
} from '../shared/presets.js';
import { decodeCsvBuffer, parseMaintenanceCsv } from '../shared/csv.js';
import { getTodayIsoDate } from '../shared/status.js';
import type {
  AppSettings,
  InstalledEquipment,
  MaintenanceItem,
  MaintenanceRecord,
  MaintenanceStore,
  SystemVersionEntry,
  VehicleCustomizationSetting,
  VehicleProfile,
} from '../shared/types.js';

export function createEmptyStore(): MaintenanceStore {
  return {
    version: 1,
    vehicles: [],
    items: [],
    records: [],
    equipments: [],
    systemVersions: [],
    customizations: [],
    settings: { ...DEFAULT_SETTINGS },
    updatedAt: new Date().toISOString(),
  };
}

function normalizeStore(raw: unknown): MaintenanceStore {
  if (!raw || typeof raw !== 'object') {
    throw new Error('ストアデータの形式が不正です。');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error('サポートされていないストアバージョンです。');
  }
  if (!Array.isArray(obj.vehicles) || !Array.isArray(obj.items) || !Array.isArray(obj.records)) {
    throw new Error('必須配列フィールド（vehicles, items, records）が不足しています。');
  }

  const rawSettings = (obj.settings ?? {}) as Partial<AppSettings>;
  const settings: AppSettings = {
    dueSoonDays:
      typeof rawSettings.dueSoonDays === 'number' && rawSettings.dueSoonDays >= 0
        ? rawSettings.dueSoonDays
        : DEFAULT_SETTINGS.dueSoonDays,
    dueSoonKm:
      typeof rawSettings.dueSoonKm === 'number' && rawSettings.dueSoonKm >= 0
        ? rawSettings.dueSoonKm
        : DEFAULT_SETTINGS.dueSoonKm,
  };

  return {
    version: 1,
    vehicles: obj.vehicles as VehicleProfile[],
    items: obj.items as MaintenanceItem[],
    records: obj.records as MaintenanceRecord[],
    equipments: Array.isArray(obj.equipments) ? (obj.equipments as InstalledEquipment[]) : [],
    systemVersions: Array.isArray(obj.systemVersions)
      ? (obj.systemVersions as SystemVersionEntry[])
      : [],
    customizations: Array.isArray(obj.customizations)
      ? (obj.customizations as VehicleCustomizationSetting[])
      : [],
    settings,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

export class StoreError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 404 = 400,
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

export class LocalMaintenanceStore {
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async read(): Promise<MaintenanceStore> {
    try {
      const content = await fs.readFile(this.filePath, 'utf-8');
      return normalizeStore(JSON.parse(content));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return createEmptyStore();
      }
      throw err;
    }
  }

  private async writeAtomic(store: MaintenanceStore): Promise<MaintenanceStore> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = JSON.stringify(store, null, 2);
    await fs.writeFile(tmpPath, payload, 'utf-8');
    await fs.rename(tmpPath, this.filePath);
    return store;
  }

  async mutate<T>(fn: (store: MaintenanceStore) => T | Promise<T>): Promise<{
    store: MaintenanceStore;
    result: T;
  }> {
    const task = this.writeQueue.then(async () => {
      const store = await this.read();
      const result = await fn(store);
      store.updatedAt = new Date().toISOString();
      await this.writeAtomic(store);
      return { store, result };
    });

    this.writeQueue = task.catch(() => undefined);
    return task;
  }

  async addVehicle(
    input: Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'> & {
      applyMaintenancePresets?: boolean;
      applySystemVersionPresets?: boolean;
    },
  ): Promise<VehicleProfile> {
    const { result } = await this.mutate((store) => {
      const now = new Date().toISOString();
      const vehicleId = randomUUID();
      const vehicle: VehicleProfile = {
        id: vehicleId,
        name: input.name.trim(),
        makeModel: input.makeModel.trim(),
        modelCode: input.modelCode?.trim() || undefined,
        typeDesignationNumber: input.typeDesignationNumber.trim(),
        classificationNumber: input.classificationNumber.trim(),
        chassisNumber: input.chassisNumber.trim(),
        firstRegistrationDate: input.firstRegistrationDate?.trim() || undefined,
        firstRegistrationYearMonth:
          input.firstRegistrationYearMonth?.trim() ||
          (input.firstRegistrationDate?.trim()
            ? input.firstRegistrationDate.trim().slice(0, 7)
            : undefined),
        plateNumber: input.plateNumber?.trim() || undefined,
        currentOdometerKm: input.currentOdometerKm,
        odometerUpdatedAt: input.odometerUpdatedAt?.trim() || undefined,
        inspectionDueDate: input.inspectionDueDate?.trim() || undefined,
        customFields: Array.isArray(input.customFields)
          ? input.customFields
              .map((f) => ({
                id: f.id?.trim() || randomUUID(),
                label: (f.label ?? '').trim(),
                value: (f.value ?? '').trim(),
              }))
              .filter((f) => f.label || f.value)
          : undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      store.vehicles.push(vehicle);

      if (input.applyMaintenancePresets !== false) {
        MAINTENANCE_ITEM_PRESETS.forEach((preset, idx) => {
          store.items.push({
            id: randomUUID(),
            vehicleId,
            name: preset.name,
            category: preset.category,
            oemSpec: preset.oemSpec,
            installedPart: preset.installedPart,
            intervalMonths: preset.intervalMonths,
            intervalKm: preset.intervalKm,
            archived: false,
            notes: preset.notes,
            sortOrder: idx + 1,
            createdAt: now,
            updatedAt: now,
          });
        });
      }

      if (input.applySystemVersionPresets) {
        SYSTEM_VERSION_PRESETS.forEach((preset) => {
          store.systemVersions.push({
            id: randomUUID(),
            vehicleId,
            category: preset.category,
            name: preset.name,
            currentVersion: '',
            menuPathHint: preset.menuPathHint,
            createdAt: now,
            updatedAt: now,
          });
        });
      }

      return vehicle;
    });
    return result;
  }

  async updateVehicle(
    id: string,
    patch: Partial<Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Promise<VehicleProfile> {
    const { result } = await this.mutate((store) => {
      const target = store.vehicles.find((v) => v.id === id);
      if (!target) throw new StoreError('指定された車両が見つかりません。', 404);

      if (patch.name !== undefined) target.name = patch.name.trim();
      if (patch.makeModel !== undefined) target.makeModel = patch.makeModel.trim();
      if (patch.modelCode !== undefined) target.modelCode = patch.modelCode.trim() || undefined;
      if (patch.typeDesignationNumber !== undefined) {
        target.typeDesignationNumber = patch.typeDesignationNumber.trim();
      }
      if (patch.classificationNumber !== undefined) {
        target.classificationNumber = patch.classificationNumber.trim();
      }
      if (patch.chassisNumber !== undefined) target.chassisNumber = patch.chassisNumber.trim();
      if (patch.firstRegistrationDate !== undefined) {
        target.firstRegistrationDate = patch.firstRegistrationDate.trim() || undefined;
        if (target.firstRegistrationDate && patch.firstRegistrationYearMonth === undefined) {
          target.firstRegistrationYearMonth = target.firstRegistrationDate.slice(0, 7);
        }
      }
      if (patch.firstRegistrationYearMonth !== undefined) {
        target.firstRegistrationYearMonth = patch.firstRegistrationYearMonth.trim() || undefined;
      }
      if (patch.plateNumber !== undefined) {
        target.plateNumber = patch.plateNumber.trim() || undefined;
      }
      if (patch.currentOdometerKm !== undefined) {
        target.currentOdometerKm = patch.currentOdometerKm;
      }
      if (patch.odometerUpdatedAt !== undefined) {
        target.odometerUpdatedAt = patch.odometerUpdatedAt.trim() || undefined;
      }
      if (patch.inspectionDueDate !== undefined) {
        target.inspectionDueDate = patch.inspectionDueDate.trim() || undefined;
      }
      if (patch.customFields !== undefined) {
        const cleaned = Array.isArray(patch.customFields)
          ? patch.customFields
              .map((f) => ({
                id: f.id?.trim() || randomUUID(),
                label: (f.label ?? '').trim(),
                value: (f.value ?? '').trim(),
              }))
              .filter((f) => f.label || f.value)
          : [];
        target.customFields = cleaned.length > 0 ? cleaned : undefined;
      }
      if (patch.notes !== undefined) target.notes = patch.notes.trim() || undefined;
      target.updatedAt = new Date().toISOString();
      return target;
    });
    return result;
  }

  async deleteVehicle(id: string): Promise<{ deletedId: string }> {
    const { result } = await this.mutate((store) => {
      const idx = store.vehicles.findIndex((v) => v.id === id);
      if (idx === -1) throw new StoreError('指定された車両が見つかりません。', 404);

      store.vehicles.splice(idx, 1);
      store.items = store.items.filter((i) => i.vehicleId !== id);
      store.records = store.records.filter((r) => r.vehicleId !== id);
      store.equipments = store.equipments.filter((e) => e.vehicleId !== id);
      store.systemVersions = store.systemVersions.filter((s) => s.vehicleId !== id);
      store.customizations = (store.customizations ?? []).filter((c) => c.vehicleId !== id);
      return { deletedId: id };
    });
    return result;
  }

  async addItem(
    input: Omit<MaintenanceItem, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'> & {
      sortOrder?: number;
    },
  ): Promise<MaintenanceItem> {
    const { result } = await this.mutate((store) => {
      if (!store.vehicles.some((v) => v.id === input.vehicleId)) {
        throw new StoreError('対象の車両が存在しません。', 404);
      }
      const now = new Date().toISOString();
      const maxOrder = store.items
        .filter((i) => i.vehicleId === input.vehicleId)
        .reduce((max, i) => Math.max(max, i.sortOrder), 0);

      const item: MaintenanceItem = {
        id: randomUUID(),
        vehicleId: input.vehicleId,
        name: input.name.trim(),
        category: input.category,
        oemSpec: input.oemSpec.trim(),
        installedPart: input.installedPart.trim(),
        plannedPart: input.plannedPart?.trim() || undefined,
        intervalMonths: input.intervalMonths ?? null,
        intervalKm: input.intervalKm ?? null,
        kmTrackingMode: input.kmTrackingMode === 'active_usage' ? 'active_usage' : 'vehicle_odo',
        manualNextDueDate: input.manualNextDueDate?.trim() || null,
        manualNextDueKm: input.manualNextDueKm ?? null,
        useFirstRegistrationAsBaseline:
          input.useFirstRegistrationAsBaseline !== undefined
            ? Boolean(input.useFirstRegistrationAsBaseline)
            : true,
        archived: Boolean(input.archived),
        notes: input.notes?.trim() || undefined,
        sortOrder: input.sortOrder ?? maxOrder + 1,
        createdAt: now,
        updatedAt: now,
      };
      store.items.push(item);
      return item;
    });
    return result;
  }

  async updateItem(
    id: string,
    patch: Partial<Omit<MaintenanceItem, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<MaintenanceItem> {
    const { result } = await this.mutate((store) => {
      const target = store.items.find((i) => i.id === id);
      if (!target) throw new StoreError('指定された整備項目が見つかりません。', 404);

      if (patch.name !== undefined) target.name = patch.name.trim();
      if (patch.category !== undefined) target.category = patch.category;
      if (patch.oemSpec !== undefined) target.oemSpec = patch.oemSpec.trim();
      if (patch.installedPart !== undefined) target.installedPart = patch.installedPart.trim();
      if (patch.plannedPart !== undefined) {
        target.plannedPart = patch.plannedPart.trim() || undefined;
      }
      if (patch.intervalMonths !== undefined) target.intervalMonths = patch.intervalMonths;
      if (patch.intervalKm !== undefined) target.intervalKm = patch.intervalKm;
      if (patch.kmTrackingMode !== undefined) target.kmTrackingMode = patch.kmTrackingMode;
      if (patch.manualNextDueDate !== undefined) {
        target.manualNextDueDate = patch.manualNextDueDate?.trim() || null;
      }
      if (patch.manualNextDueKm !== undefined) target.manualNextDueKm = patch.manualNextDueKm;
      if (patch.useFirstRegistrationAsBaseline !== undefined) {
        target.useFirstRegistrationAsBaseline = Boolean(patch.useFirstRegistrationAsBaseline);
      }
      if (patch.archived !== undefined) target.archived = Boolean(patch.archived);
      if (patch.notes !== undefined) target.notes = patch.notes.trim() || undefined;
      if (patch.sortOrder !== undefined) target.sortOrder = patch.sortOrder;
      target.updatedAt = new Date().toISOString();
      return target;
    });
    return result;
  }

  async deleteItem(id: string): Promise<{ deletedId: string }> {
    const { result } = await this.mutate((store) => {
      const idx = store.items.findIndex((i) => i.id === id);
      if (idx === -1) throw new StoreError('指定された整備項目が見つかりません。', 404);

      store.items.splice(idx, 1);
      store.records = store.records.filter((r) => r.itemId !== id);
      return { deletedId: id };
    });
    return result;
  }

  async addRecord(
    input: Omit<MaintenanceRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      updateInstalledPart?: boolean;
      updateVehicleOdometer?: boolean;
    },
  ): Promise<MaintenanceRecord> {
    const { result } = await this.mutate((store) => {
      const item = store.items.find((i) => i.id === input.itemId);
      if (!item) throw new StoreError('対象の整備項目が見つかりません。', 404);
      const vehicle = store.vehicles.find((v) => v.id === item.vehicleId);
      if (!vehicle) throw new StoreError('対象の車両が見つかりません。', 404);

      const now = new Date().toISOString();
      const partsCostYen = input.partsCostYen ?? null;
      const laborCostYen = input.laborCostYen ?? null;
      const costYen =
        input.costYen != null
          ? input.costYen
          : partsCostYen != null || laborCostYen != null
            ? (partsCostYen ?? 0) + (laborCostYen ?? 0)
            : null;
      const record: MaintenanceRecord = {
        id: randomUUID(),
        vehicleId: item.vehicleId,
        itemId: item.id,
        performedAt: input.performedAt.trim(),
        performer: input.performer,
        shopName: input.shopName?.trim() || undefined,
        actionType: input.actionType.trim(),
        partUsed: input.partUsed?.trim() || undefined,
        odometerKm: input.odometerKm ?? null,
        partsCostYen,
        laborCostYen,
        costYen,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      store.records.push(record);

      const isFutureRecord = record.performedAt >= getTodayIsoDate();

      if (input.updateInstalledPart && record.partUsed) {
        if (isFutureRecord) {
          item.plannedPart = record.partUsed;
        } else {
          item.installedPart = record.partUsed;
          if (item.plannedPart) {
            item.plannedPart = undefined;
          }
        }
        item.updatedAt = now;
      }

      if (
        !isFutureRecord &&
        input.updateVehicleOdometer &&
        record.odometerKm != null &&
        (vehicle.currentOdometerKm == null || record.odometerKm > vehicle.currentOdometerKm)
      ) {
        vehicle.currentOdometerKm = record.odometerKm;
        vehicle.odometerUpdatedAt = record.performedAt;
        vehicle.updatedAt = now;
      }

      return record;
    });
    return result;
  }

  async updateRecord(
    id: string,
    patch: Partial<
      Omit<MaintenanceRecord, 'id' | 'vehicleId' | 'itemId' | 'createdAt' | 'updatedAt'>
    > & {
      updateInstalledPart?: boolean;
    },
  ): Promise<MaintenanceRecord> {
    const { result } = await this.mutate((store) => {
      const target = store.records.find((r) => r.id === id);
      if (!target) throw new StoreError('指定された整備記録が見つかりません。', 404);

      if (patch.performedAt !== undefined) target.performedAt = patch.performedAt.trim();
      if (patch.performer !== undefined) target.performer = patch.performer;
      if (patch.shopName !== undefined) target.shopName = patch.shopName.trim() || undefined;
      if (patch.actionType !== undefined) target.actionType = patch.actionType.trim();
      if (patch.partUsed !== undefined) target.partUsed = patch.partUsed.trim() || undefined;
      if (patch.odometerKm !== undefined) target.odometerKm = patch.odometerKm;
      if (patch.partsCostYen !== undefined) target.partsCostYen = patch.partsCostYen;
      if (patch.laborCostYen !== undefined) target.laborCostYen = patch.laborCostYen;
      if (patch.costYen !== undefined) {
        target.costYen = patch.costYen;
      } else if (patch.partsCostYen !== undefined || patch.laborCostYen !== undefined) {
        target.costYen =
          target.partsCostYen != null || target.laborCostYen != null
            ? (target.partsCostYen ?? 0) + (target.laborCostYen ?? 0)
            : null;
      }
      if (patch.notes !== undefined) target.notes = patch.notes.trim() || undefined;

      const now = new Date().toISOString();
      target.updatedAt = now;

      if (patch.updateInstalledPart && target.partUsed) {
        const item = store.items.find((i) => i.id === target.itemId);
        if (item) {
          if (target.performedAt >= getTodayIsoDate()) {
            item.plannedPart = target.partUsed;
          } else {
            item.installedPart = target.partUsed;
            if (item.plannedPart) {
              item.plannedPart = undefined;
            }
          }
          item.updatedAt = now;
        }
      }

      return target;
    });
    return result;
  }

  async deleteRecord(id: string): Promise<{ deletedId: string }> {
    const { result } = await this.mutate((store) => {
      const idx = store.records.findIndex((r) => r.id === id);
      if (idx === -1) throw new StoreError('指定された整備記録が見つかりません。', 404);
      store.records.splice(idx, 1);
      return { deletedId: id };
    });
    return result;
  }

  async addEquipment(
    input: Omit<InstalledEquipment, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<InstalledEquipment> {
    const { result } = await this.mutate((store) => {
      if (!store.vehicles.some((v) => v.id === input.vehicleId)) {
        throw new StoreError('対象の車両が存在しません。', 404);
      }
      const now = new Date().toISOString();
      const eq: InstalledEquipment = {
        ...input,
        id: randomUUID(),
        name: input.name.trim(),
        createdAt: now,
        updatedAt: now,
      };
      store.equipments.push(eq);
      return eq;
    });
    return result;
  }

  async updateEquipment(
    id: string,
    patch: Partial<Omit<InstalledEquipment, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<InstalledEquipment> {
    const { result } = await this.mutate((store) => {
      const target = store.equipments.find((e) => e.id === id);
      if (!target) throw new StoreError('指定された電装品が見つかりません。', 404);

      Object.assign(target, patch);
      if (patch.name !== undefined) target.name = patch.name.trim();
      target.updatedAt = new Date().toISOString();
      return target;
    });
    return result;
  }

  async deleteEquipment(id: string): Promise<{ deletedId: string }> {
    const { result } = await this.mutate((store) => {
      const idx = store.equipments.findIndex((e) => e.id === id);
      if (idx === -1) throw new StoreError('指定された電装品が見つかりません。', 404);
      store.equipments.splice(idx, 1);
      return { deletedId: id };
    });
    return result;
  }

  async addSystemVersion(
    input: Omit<SystemVersionEntry, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<SystemVersionEntry> {
    const { result } = await this.mutate((store) => {
      if (!store.vehicles.some((v) => v.id === input.vehicleId)) {
        throw new StoreError('対象の車両が存在しません。', 404);
      }
      const now = new Date().toISOString();
      const entry: SystemVersionEntry = {
        ...input,
        id: randomUUID(),
        name: input.name.trim(),
        currentVersion: input.currentVersion.trim(),
        createdAt: now,
        updatedAt: now,
      };
      store.systemVersions.push(entry);
      return entry;
    });
    return result;
  }

  async updateSystemVersion(
    id: string,
    patch: Partial<Omit<SystemVersionEntry, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<SystemVersionEntry> {
    const { result } = await this.mutate((store) => {
      const target = store.systemVersions.find((s) => s.id === id);
      if (!target) throw new StoreError('指定されたバージョン項目が見つかりません。', 404);

      Object.assign(target, patch);
      if (patch.name !== undefined) target.name = patch.name.trim();
      if (patch.currentVersion !== undefined) {
        target.currentVersion = patch.currentVersion.trim();
      }
      target.updatedAt = new Date().toISOString();
      return target;
    });
    return result;
  }

  async deleteSystemVersion(id: string): Promise<{ deletedId: string }> {
    const { result } = await this.mutate((store) => {
      const idx = store.systemVersions.findIndex((s) => s.id === id);
      if (idx === -1) throw new StoreError('指定されたバージョン項目が見つかりません。', 404);
      store.systemVersions.splice(idx, 1);
      return { deletedId: id };
    });
    return result;
  }

  async addCustomization(
    input: Omit<VehicleCustomizationSetting, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<VehicleCustomizationSetting> {
    const { result } = await this.mutate((store) => {
      if (!store.vehicles.some((v) => v.id === input.vehicleId)) {
        throw new StoreError('対象の車両が存在しません。', 404);
      }
      const now = new Date().toISOString();
      const entry: VehicleCustomizationSetting = {
        ...input,
        id: randomUUID(),
        category: input.category.trim() || 'カスタマイズ',
        name: input.name.trim(),
        availableOptions: input.availableOptions.trim(),
        defaultValue: input.defaultValue.trim(),
        currentValue: input.currentValue.trim(),
        createdAt: now,
        updatedAt: now,
      };
      if (!store.customizations) store.customizations = [];
      store.customizations.push(entry);
      return entry;
    });
    return result;
  }

  async updateCustomization(
    id: string,
    patch: Partial<
      Omit<VehicleCustomizationSetting, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<VehicleCustomizationSetting> {
    const { result } = await this.mutate((store) => {
      const list = store.customizations ?? [];
      const target = list.find((c) => c.id === id);
      if (!target) throw new StoreError('指定されたカスタマイズ項目が見つかりません。', 404);

      Object.assign(target, patch);
      if (patch.name !== undefined) target.name = patch.name.trim();
      if (patch.currentValue !== undefined) target.currentValue = patch.currentValue.trim();
      target.updatedAt = new Date().toISOString();
      return target;
    });
    return result;
  }

  async deleteCustomization(id: string): Promise<{ deletedId: string }> {
    const { result } = await this.mutate((store) => {
      const list = store.customizations ?? [];
      const idx = list.findIndex((c) => c.id === id);
      if (idx === -1) throw new StoreError('指定されたカスタマイズ項目が見つかりません。', 404);
      list.splice(idx, 1);
      store.customizations = list;
      return { deletedId: id };
    });
    return result;
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const { result } = await this.mutate((store) => {
      if (patch.dueSoonDays !== undefined) {
        if (typeof patch.dueSoonDays !== 'number' || patch.dueSoonDays < 0) {
          throw new StoreError('dueSoonDays は 0 以上の数値である必要があります。', 400);
        }
        store.settings.dueSoonDays = patch.dueSoonDays;
      }
      if (patch.dueSoonKm !== undefined) {
        if (typeof patch.dueSoonKm !== 'number' || patch.dueSoonKm < 0) {
          throw new StoreError('dueSoonKm は 0 以上の数値である必要があります。', 400);
        }
        store.settings.dueSoonKm = patch.dueSoonKm;
      }
      return store.settings;
    });
    return result;
  }

  async importCsv(params: { vehicleId: string; csvText?: string; bytesBase64?: string }): Promise<{
    createdItems: number;
    createdRecords: number;
    encoding: 'utf-8' | 'shift_jis';
    errors: string[];
  }> {
    let text = params.csvText ?? '';
    let encoding: 'utf-8' | 'shift_jis' = 'utf-8';

    if (params.bytesBase64) {
      const bytes = new Uint8Array(Buffer.from(params.bytesBase64, 'base64'));
      const decoded = decodeCsvBuffer(bytes);
      text = decoded.text;
      encoding = decoded.encoding;
    }

    if (!text.trim()) {
      throw new StoreError('CSV データが空です。', 400);
    }

    const parsed = parseMaintenanceCsv(text);
    if (parsed.rows.length === 0 && parsed.errors.length > 0) {
      throw new StoreError(parsed.errors[0] ?? 'CSV の解析に失敗しました。', 400);
    }

    const { result } = await this.mutate((store) => {
      if (!store.vehicles.some((v) => v.id === params.vehicleId)) {
        throw new StoreError('対象の車両が見つかりません。', 404);
      }

      const now = new Date().toISOString();
      let createdItems = 0;
      let createdRecords = 0;

      let maxSort = store.items
        .filter((i) => i.vehicleId === params.vehicleId)
        .reduce((max, i) => Math.max(max, i.sortOrder), 0);

      for (const row of parsed.rows) {
        let item = store.items.find(
          (i) => i.vehicleId === params.vehicleId && i.name === row.itemName,
        );
        if (!item) {
          maxSort += 1;
          item = {
            id: randomUUID(),
            vehicleId: params.vehicleId,
            name: row.itemName,
            category: row.category,
            oemSpec: row.oemSpec,
            installedPart: row.installedPart || row.partUsed,
            intervalMonths: row.intervalMonths,
            intervalKm: row.intervalKm,
            archived: false,
            notes: row.performedAt ? undefined : row.notes || undefined,
            sortOrder: maxSort,
            createdAt: now,
            updatedAt: now,
          };
          store.items.push(item);
          createdItems += 1;
        }

        if (row.performedAt) {
          store.records.push({
            id: randomUUID(),
            vehicleId: params.vehicleId,
            itemId: item.id,
            performedAt: row.performedAt,
            performer: row.performer,
            shopName: row.shopName || undefined,
            actionType: row.actionType || '実施',
            partUsed: row.partUsed || undefined,
            odometerKm: row.odometerKm,
            costYen: row.costYen,
            notes: row.notes || undefined,
            createdAt: now,
            updatedAt: now,
          });
          createdRecords += 1;
        }
      }

      return { createdItems, createdRecords };
    });

    return {
      ...result,
      encoding,
      errors: parsed.errors,
    };
  }

  async replaceStore(rawData: unknown): Promise<MaintenanceStore> {
    let normalized: MaintenanceStore;
    try {
      normalized = normalizeStore(rawData);
    } catch (err) {
      throw new StoreError(
        err instanceof Error ? err.message : 'ストアデータの形式が不正です。',
        400,
      );
    }

    const { store } = await this.mutate((current) => {
      current.vehicles = normalized.vehicles;
      current.items = normalized.items;
      current.records = normalized.records;
      current.equipments = normalized.equipments;
      current.systemVersions = normalized.systemVersions;
      current.customizations = normalized.customizations ?? [];
      current.settings = normalized.settings;
    });
    return store;
  }
}
