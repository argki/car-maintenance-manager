export type MaintenanceCategory =
  | 'oil_fluid'
  | 'tire_wheel'
  | 'battery_electric'
  | 'installed_equipment'
  | 'filter_consumable'
  | 'body_coating'
  | 'inspection'
  | 'other';

export type PerformerType = 'self' | 'shop';

export type MaintenanceStatus = 'ok' | 'due_soon' | 'overdue' | 'unscheduled' | 'archived';

export interface VehicleCustomField {
  id: string;
  label: string;
  value: string;
}

export interface VehicleProfile {
  id: string;
  name: string;
  makeModel: string;
  modelCode?: string;
  typeDesignationNumber: string;
  classificationNumber: string;
  chassisNumber: string;
  firstRegistrationDate?: string;
  firstRegistrationYearMonth?: string;
  plateNumber?: string;
  currentOdometerKm?: number;
  odometerUpdatedAt?: string;
  inspectionDueDate?: string;
  customFields?: VehicleCustomField[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceItem {
  id: string;
  vehicleId: string;
  name: string;
  category: MaintenanceCategory;
  oemSpec: string;
  installedPart: string;
  plannedPart?: string;
  intervalMonths?: number | null;
  intervalKm?: number | null;
  kmTrackingMode?: 'vehicle_odo' | 'active_usage';
  manualNextDueDate?: string | null;
  manualNextDueKm?: number | null;
  useFirstRegistrationAsBaseline?: boolean;
  archived: boolean;
  notes?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  itemId: string;
  performedAt: string;
  performer: PerformerType;
  shopName?: string;
  actionType: string;
  partUsed?: string;
  odometerKm?: number | null;
  partsCostYen?: number | null;
  laborCostYen?: number | null;
  costYen?: number | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  dueSoonDays: number;
  dueSoonKm: number;
}

export type EquipmentCategory =
  | 'dashcam'
  | 'etc'
  | 'radar_detector'
  | 'digital_mirror'
  | 'navigation_audio'
  | 'camera'
  | 'power_usb'
  | 'convenience_security'
  | 'other';

export interface InstalledEquipment {
  id: string;
  vehicleId: string;
  category: EquipmentCategory;
  name: string;
  manufacturer?: string;
  modelNumber?: string;
  serialNumber?: string;
  installedAt?: string;
  installerType?: PerformerType;
  shopName?: string;
  powerSource?: string;
  dashcamCameraLayout?: string;
  sdCardModel?: string;
  sdCardEnduranceSpec?: string;
  sdCardInstalledAt?: string;
  sdCardLastFormattedAt?: string;
  etcType?: 'ETC' | 'ETC2.0';
  etcManagementNumber?: string;
  etcModelApprovalNumber?: string;
  etcLastSetupDate?: string;
  etcSetupShopName?: string;
  etcSetupPlateNumber?: string;
  etcHasTowing?: boolean;
  radarDataVersion?: string;
  radarLastUpdatedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type SystemVersionCategory =
  | 'cid_firmware'
  | 'nav_map_full'
  | 'nav_map_diff'
  | 'hd_map_eyesight'
  | 'gracenote_db'
  | 'voice_recognition'
  | 'dcm_comm'
  | 'custom';

export interface SystemVersionEntry {
  id: string;
  vehicleId: string;
  category: SystemVersionCategory;
  name: string;
  currentVersion: string;
  previousVersion?: string;
  updatedDate?: string;
  performer?: PerformerType;
  shopName?: string;
  updateMethod?: string;
  costYen?: number | null;
  menuPathHint?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CustomizationScope = 'cid' | 'dealer' | 'both';

export interface VehicleCustomizationSetting {
  id: string;
  vehicleId: string;
  category: string;
  name: string;
  description?: string;
  availableOptions: string;
  defaultValue: string;
  currentValue: string;
  scope: CustomizationScope;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceStore {
  version: 1;
  vehicles: VehicleProfile[];
  items: MaintenanceItem[];
  records: MaintenanceRecord[];
  equipments: InstalledEquipment[];
  systemVersions: SystemVersionEntry[];
  customizations?: VehicleCustomizationSetting[];
  settings: AppSettings;
  updatedAt: string;
}

export interface ComputedItemStatus {
  status: MaintenanceStatus;
  latestRecord: MaintenanceRecord | null;
  upcomingRecord: MaintenanceRecord | null;
  nextDueDate: string | null;
  nextDueKm: number | null;
  daysRemaining: number | null;
  kmRemaining: number | null;
  activeUsageKm?: number | null;
}
