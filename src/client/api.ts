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

export const CLIENT_ID: string =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;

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
  getStore: () => requestJson<MaintenanceStore>('/api/store'),

  addVehicle: (
    payload: Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'> & {
      applyMaintenancePresets?: boolean;
      applySystemVersionPresets?: boolean;
    },
  ) =>
    requestJson<VehicleProfile>('/api/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateVehicle: (
    id: string,
    patch: Partial<Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'>>,
  ) =>
    requestJson<VehicleProfile>(`/api/vehicles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteVehicle: (id: string) =>
    requestJson<{ deletedId: string }>(`/api/vehicles/${id}`, { method: 'DELETE' }),

  addItem: (
    payload: Omit<MaintenanceItem, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'> & {
      sortOrder?: number;
    },
  ) =>
    requestJson<MaintenanceItem>('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateItem: (
    id: string,
    patch: Partial<Omit<MaintenanceItem, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ) =>
    requestJson<MaintenanceItem>(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteItem: (id: string) =>
    requestJson<{ deletedId: string }>(`/api/items/${id}`, { method: 'DELETE' }),

  addRecord: (
    payload: Omit<MaintenanceRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      updateInstalledPart?: boolean;
      updateVehicleOdometer?: boolean;
    },
  ) =>
    requestJson<MaintenanceRecord>('/api/records', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRecord: (
    id: string,
    patch: Partial<
      Omit<MaintenanceRecord, 'id' | 'vehicleId' | 'itemId' | 'createdAt' | 'updatedAt'>
    > & { updateInstalledPart?: boolean },
  ) =>
    requestJson<MaintenanceRecord>(`/api/records/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteRecord: (id: string) =>
    requestJson<{ deletedId: string }>(`/api/records/${id}`, { method: 'DELETE' }),

  addEquipment: (payload: Omit<InstalledEquipment, 'id' | 'createdAt' | 'updatedAt'>) =>
    requestJson<InstalledEquipment>('/api/equipments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateEquipment: (
    id: string,
    patch: Partial<Omit<InstalledEquipment, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ) =>
    requestJson<InstalledEquipment>(`/api/equipments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteEquipment: (id: string) =>
    requestJson<{ deletedId: string }>(`/api/equipments/${id}`, { method: 'DELETE' }),

  addSystemVersion: (payload: Omit<SystemVersionEntry, 'id' | 'createdAt' | 'updatedAt'>) =>
    requestJson<SystemVersionEntry>('/api/system-versions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSystemVersion: (
    id: string,
    patch: Partial<Omit<SystemVersionEntry, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ) =>
    requestJson<SystemVersionEntry>(`/api/system-versions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteSystemVersion: (id: string) =>
    requestJson<{ deletedId: string }>(`/api/system-versions/${id}`, { method: 'DELETE' }),

  addCustomization: (
    payload: Omit<VehicleCustomizationSetting, 'id' | 'createdAt' | 'updatedAt'>,
  ) =>
    requestJson<VehicleCustomizationSetting>('/api/customizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCustomization: (
    id: string,
    patch: Partial<
      Omit<VehicleCustomizationSetting, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>
    >,
  ) =>
    requestJson<VehicleCustomizationSetting>(`/api/customizations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteCustomization: (id: string) =>
    requestJson<{ deletedId: string }>(`/api/customizations/${id}`, { method: 'DELETE' }),

  updateSettings: (patch: Partial<AppSettings>) =>
    requestJson<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  importCsv: (payload: { vehicleId: string; csvText?: string; bytesBase64?: string }) =>
    requestJson<{
      createdItems: number;
      createdRecords: number;
      encoding: 'utf-8' | 'shift_jis';
      errors: string[];
    }>('/api/import-csv', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  replaceStore: (store: MaintenanceStore) =>
    requestJson<MaintenanceStore>('/api/import', {
      method: 'POST',
      body: JSON.stringify(store),
    }),
};
