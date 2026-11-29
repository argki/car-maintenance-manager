import {
  createEmptyStore,
  MaintenanceStoreEngine,
  normalizeStore,
  type StoreBackend,
} from '../shared/storeEngine.js';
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

export const IS_STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true';
export const LOCAL_STORAGE_STORE_KEY = 'car_maintenance_store_v1';

export const CLIENT_ID: string =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;

class LocalStorageBackend implements StoreBackend {
  private writeQueue: Promise<unknown> = Promise.resolve();

  async read(): Promise<MaintenanceStore> {
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_STORE_KEY);
      if (!raw) return createEmptyStore();
      return normalizeStore(JSON.parse(raw));
    } catch {
      return createEmptyStore();
    }
  }

  async mutate<T>(fn: (store: MaintenanceStore) => T | Promise<T>): Promise<{
    store: MaintenanceStore;
    result: T;
  }> {
    const task = this.writeQueue.then(async () => {
      const store = await this.read();
      const result = await fn(store);
      store.updatedAt = new Date().toISOString();
      window.localStorage.setItem(LOCAL_STORAGE_STORE_KEY, JSON.stringify(store));
      return { store, result };
    });

    this.writeQueue = task.catch(() => undefined);
    return task;
  }
}

const staticEngine = new MaintenanceStoreEngine(new LocalStorageBackend());

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('X-Client-Id', CLIENT_ID);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getStore: (): Promise<MaintenanceStore> =>
    IS_STATIC_MODE ? staticEngine.read() : requestJson<MaintenanceStore>('/api/store'),

  addVehicle: (
    payload: Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'> & {
      applyMaintenancePresets?: boolean;
      applySystemVersionPresets?: boolean;
    },
  ): Promise<VehicleProfile> =>
    IS_STATIC_MODE
      ? staticEngine.addVehicle(payload)
      : requestJson<VehicleProfile>('/api/vehicles', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateVehicle: (
    id: string,
    patch: Partial<Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Promise<VehicleProfile> =>
    IS_STATIC_MODE
      ? staticEngine.updateVehicle(id, patch)
      : requestJson<VehicleProfile>(`/api/vehicles/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteVehicle: (id: string): Promise<{ deletedId: string }> =>
    IS_STATIC_MODE
      ? staticEngine.deleteVehicle(id)
      : requestJson<{ deletedId: string }>(`/api/vehicles/${id}`, { method: 'DELETE' }),

  addItem: (
    payload: Omit<MaintenanceItem, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'> & {
      sortOrder?: number;
    },
  ): Promise<MaintenanceItem> =>
    IS_STATIC_MODE
      ? staticEngine.addItem(payload)
      : requestJson<MaintenanceItem>('/api/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateItem: (
    id: string,
    patch: Partial<Omit<MaintenanceItem, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<MaintenanceItem> =>
    IS_STATIC_MODE
      ? staticEngine.updateItem(id, patch)
      : requestJson<MaintenanceItem>(`/api/items/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteItem: (id: string): Promise<{ deletedId: string }> =>
    IS_STATIC_MODE
      ? staticEngine.deleteItem(id)
      : requestJson<{ deletedId: string }>(`/api/items/${id}`, { method: 'DELETE' }),

  addRecord: (
    payload: Omit<MaintenanceRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      updateInstalledPart?: boolean;
      updateVehicleOdometer?: boolean;
    },
  ): Promise<MaintenanceRecord> =>
    IS_STATIC_MODE
      ? staticEngine.addRecord(payload)
      : requestJson<MaintenanceRecord>('/api/records', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateRecord: (
    id: string,
    patch: Partial<
      Omit<MaintenanceRecord, 'id' | 'vehicleId' | 'itemId' | 'createdAt' | 'updatedAt'>
    > & { updateInstalledPart?: boolean },
  ): Promise<MaintenanceRecord> =>
    IS_STATIC_MODE
      ? staticEngine.updateRecord(id, patch)
      : requestJson<MaintenanceRecord>(`/api/records/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteRecord: (id: string): Promise<{ deletedId: string }> =>
    IS_STATIC_MODE
      ? staticEngine.deleteRecord(id)
      : requestJson<{ deletedId: string }>(`/api/records/${id}`, { method: 'DELETE' }),

  addEquipment: (
    payload: Omit<InstalledEquipment, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<InstalledEquipment> =>
    IS_STATIC_MODE
      ? staticEngine.addEquipment(payload)
      : requestJson<InstalledEquipment>('/api/equipments', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateEquipment: (
    id: string,
    patch: Partial<Omit<InstalledEquipment, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<InstalledEquipment> =>
    IS_STATIC_MODE
      ? staticEngine.updateEquipment(id, patch)
      : requestJson<InstalledEquipment>(`/api/equipments/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteEquipment: (id: string): Promise<{ deletedId: string }> =>
    IS_STATIC_MODE
      ? staticEngine.deleteEquipment(id)
      : requestJson<{ deletedId: string }>(`/api/equipments/${id}`, { method: 'DELETE' }),

  addSystemVersion: (
    payload: Omit<SystemVersionEntry, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<SystemVersionEntry> =>
    IS_STATIC_MODE
      ? staticEngine.addSystemVersion(payload)
      : requestJson<SystemVersionEntry>('/api/system-versions', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateSystemVersion: (
    id: string,
    patch: Partial<Omit<SystemVersionEntry, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<SystemVersionEntry> =>
    IS_STATIC_MODE
      ? staticEngine.updateSystemVersion(id, patch)
      : requestJson<SystemVersionEntry>(`/api/system-versions/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteSystemVersion: (id: string): Promise<{ deletedId: string }> =>
    IS_STATIC_MODE
      ? staticEngine.deleteSystemVersion(id)
      : requestJson<{ deletedId: string }>(`/api/system-versions/${id}`, { method: 'DELETE' }),

  addCustomization: (
    payload: Omit<VehicleCustomizationSetting, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<VehicleCustomizationSetting> =>
    IS_STATIC_MODE
      ? staticEngine.addCustomization(payload)
      : requestJson<VehicleCustomizationSetting>('/api/customizations', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateCustomization: (
    id: string,
    patch: Partial<
      Omit<VehicleCustomizationSetting, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<VehicleCustomizationSetting> =>
    IS_STATIC_MODE
      ? staticEngine.updateCustomization(id, patch)
      : requestJson<VehicleCustomizationSetting>(`/api/customizations/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteCustomization: (id: string): Promise<{ deletedId: string }> =>
    IS_STATIC_MODE
      ? staticEngine.deleteCustomization(id)
      : requestJson<{ deletedId: string }>(`/api/customizations/${id}`, { method: 'DELETE' }),

  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    IS_STATIC_MODE
      ? staticEngine.updateSettings(patch)
      : requestJson<AppSettings>('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(patch),
        }),

  importCsv: (payload: {
    vehicleId: string;
    csvText?: string;
    bytesBase64?: string;
  }): Promise<{
    createdItems: number;
    createdRecords: number;
    encoding: 'utf-8' | 'shift_jis';
    errors: string[];
  }> =>
    IS_STATIC_MODE
      ? staticEngine.importCsv(payload)
      : requestJson<{
          createdItems: number;
          createdRecords: number;
          encoding: 'utf-8' | 'shift_jis';
          errors: string[];
        }>('/api/import-csv', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  replaceStore: (store: MaintenanceStore): Promise<MaintenanceStore> =>
    IS_STATIC_MODE
      ? staticEngine.replaceStore(store)
      : requestJson<MaintenanceStore>('/api/import', {
          method: 'POST',
          body: JSON.stringify(store),
        }),
};
