import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  Edit3,
  Plus,
  Settings,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { SYSTEM_VERSION_CATEGORY_LABELS } from '../../shared/presets.js';
import {
  decodeCsvBuffer,
  exportItemsToCsv,
  exportRecordsToCsv,
  parseMaintenanceCsv,
  type ParsedCsvMaintenanceRow,
} from '../../shared/csv.js';
import { formatDateWithWareki } from '../../shared/wareki.js';
import { getTodayIsoDate } from '../../shared/status.js';
import { CustomizationModal, SystemVersionModal } from './Modals.js';
import type {
  AppSettings,
  MaintenanceItem,
  MaintenanceRecord,
  MaintenanceStore,
  SystemVersionEntry,
  VehicleCustomField,
  VehicleCustomizationSetting,
  VehicleProfile,
} from '../../shared/types.js';

interface ManagementPanelProps {
  isOpen: boolean;
  onToggle: () => void;
  store: MaintenanceStore;
  selectedVehicle: VehicleProfile | null;
  vehicleItems: MaintenanceItem[];
  vehicleRecords: MaintenanceRecord[];
  vehicleSystemVersions: SystemVersionEntry[];
  vehicleCustomizations: VehicleCustomizationSetting[];
  shopSuggestions?: string[];
  onAddVehicle: (
    payload: Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'> & {
      applyMaintenancePresets?: boolean;
      applySystemVersionPresets?: boolean;
    },
  ) => Promise<void>;
  onUpdateVehicle: (
    id: string,
    patch: Partial<Omit<VehicleProfile, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeleteVehicle: (vehicle: VehicleProfile) => void;
  onAddSystemVersion: (
    payload: Omit<SystemVersionEntry, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onUpdateSystemVersion: (
    id: string,
    patch: Partial<Omit<SystemVersionEntry, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeleteSystemVersion: (entry: SystemVersionEntry) => void;
  onAddCustomization: (
    payload: Omit<VehicleCustomizationSetting, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onUpdateCustomization: (
    id: string,
    patch: Partial<
      Omit<VehicleCustomizationSetting, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>
    >,
  ) => Promise<void>;
  onDeleteCustomization: (entry: VehicleCustomizationSetting) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onImportCsv: (payload: { vehicleId: string; csvText?: string; bytesBase64?: string }) => Promise<{
    createdItems: number;
    createdRecords: number;
    encoding: 'utf-8' | 'shift_jis';
    errors: string[];
  }>;
  onImportStoreJson: (data: MaintenanceStore) => Promise<void>;
}

type PanelTab = 'vehicles' | 'versions' | 'customizations' | 'data_settings';

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ManagementPanel({
  isOpen,
  onToggle,
  store,
  selectedVehicle,
  vehicleItems,
  vehicleRecords,
  vehicleSystemVersions,
  vehicleCustomizations,
  shopSuggestions = [],
  onAddVehicle,
  onUpdateVehicle,
  onDeleteVehicle,
  onAddSystemVersion,
  onUpdateSystemVersion,
  onDeleteSystemVersion,
  onAddCustomization,
  onUpdateCustomization,
  onDeleteCustomization,
  onUpdateSettings,
  onImportCsv,
  onImportStoreJson,
}: ManagementPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('vehicles');

  // --- Vehicle Add/Edit state ---
  const [vMode, setVMode] = useState<'edit' | 'new'>(selectedVehicle ? 'edit' : 'new');
  const [vName, setVName] = useState(selectedVehicle?.name ?? '');
  const [vModelCode, setVModelCode] = useState(selectedVehicle?.modelCode ?? '');
  const [vTypeDesig, setVTypeDesig] = useState(selectedVehicle?.typeDesignationNumber ?? '');
  const [vClassNum, setVClassNum] = useState(selectedVehicle?.classificationNumber ?? '');
  const [vChassis, setVChassis] = useState(selectedVehicle?.chassisNumber ?? '');
  const [vFirstRegDate, setVFirstRegDate] = useState(selectedVehicle?.firstRegistrationDate ?? '');
  const [vFirstReg, setVFirstReg] = useState(selectedVehicle?.firstRegistrationYearMonth ?? '');
  const [vPlate, setVPlate] = useState(selectedVehicle?.plateNumber ?? '');
  const [vOdo, setVOdo] = useState(
    selectedVehicle?.currentOdometerKm != null ? String(selectedVehicle.currentOdometerKm) : '',
  );
  const [vOdoDate, setVOdoDate] = useState(selectedVehicle?.odometerUpdatedAt ?? '');
  const [vInspDue, setVInspDue] = useState(selectedVehicle?.inspectionDueDate ?? '');
  const [vCustomFields, setVCustomFields] = useState<VehicleCustomField[]>(
    selectedVehicle?.customFields ?? [],
  );
  const [vApplyPresets, setVApplyPresets] = useState(true);
  const [vApplySvPresets, setVApplySvPresets] = useState(true);

  const loadVehicleForm = (v: VehicleProfile | null, mode: 'edit' | 'new') => {
    setVMode(mode);
    if (mode === 'new' || !v) {
      setVName('');
      setVModelCode('');
      setVTypeDesig('');
      setVClassNum('');
      setVChassis('');
      setVFirstRegDate('');
      setVFirstReg('');
      setVPlate('');
      setVOdo('');
      setVOdoDate('');
      setVInspDue('');
      setVCustomFields([]);
    } else {
      setVName(v.name);
      setVModelCode(v.modelCode ?? '');
      setVTypeDesig(v.typeDesignationNumber);
      setVClassNum(v.classificationNumber);
      setVChassis(v.chassisNumber);
      setVFirstRegDate(v.firstRegistrationDate ?? '');
      setVFirstReg(v.firstRegistrationYearMonth ?? '');
      setVPlate(v.plateNumber ?? '');
      setVOdo(v.currentOdometerKm != null ? String(v.currentOdometerKm) : '');
      setVOdoDate(v.odometerUpdatedAt ?? '');
      setVInspDue(v.inspectionDueDate ?? '');
      setVCustomFields(v.customFields ?? []);
    }
  };

  const handleVehicleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      name: vName.trim(),
      makeModel: vName.trim(),
      modelCode: vModelCode.trim() || undefined,
      typeDesignationNumber: vTypeDesig.trim(),
      classificationNumber: vClassNum.trim(),
      chassisNumber: vChassis.trim(),
      firstRegistrationDate: vFirstRegDate.trim() || undefined,
      firstRegistrationYearMonth: vFirstRegDate.trim()
        ? vFirstRegDate.trim().slice(0, 7)
        : vFirstReg.trim() || undefined,
      plateNumber: vPlate.trim() || undefined,
      currentOdometerKm: vOdo.trim() ? Number(vOdo) : undefined,
      odometerUpdatedAt: vOdoDate.trim() || undefined,
      inspectionDueDate: vInspDue.trim() || undefined,
      customFields: vCustomFields
        .map((f) => ({ id: f.id, label: f.label.trim(), value: f.value.trim() }))
        .filter((f) => f.label || f.value),
    };
    if (vMode === 'new' || !selectedVehicle) {
      await onAddVehicle({
        ...payload,
        applyMaintenancePresets: vApplyPresets,
        applySystemVersionPresets: vApplySvPresets,
      });
      setVMode('edit');
    } else {
      await onUpdateVehicle(selectedVehicle.id, payload);
    }
  };

  // --- System Version & Customization Modal state ---
  const [svModal, setSvModal] = useState<{
    isOpen: boolean;
    editing?: SystemVersionEntry | null;
  }>({ isOpen: false });
  const [custSearch, setCustSearch] = useState('');
  const [custChangedOnly, setCustChangedOnly] = useState(false);
  const [custModal, setCustModal] = useState<{
    isOpen: boolean;
    editing?: VehicleCustomizationSetting | null;
  }>({ isOpen: false });

  // --- Settings & CSV Preview state ---
  const [dueSoonDays, setDueSoonDays] = useState(String(store.settings.dueSoonDays));
  const [dueSoonKm, setDueSoonKm] = useState(String(store.settings.dueSoonKm));
  const [csvBase64, setCsvBase64] = useState<string | null>(null);
  const [csvEncoding, setCsvEncoding] = useState<'utf-8' | 'shift_jis' | null>(null);
  const [csvPreviewRows, setCsvPreviewRows] = useState<ParsedCsvMaintenanceRow[]>([]);
  const [csvPreviewErrors, setCsvPreviewErrors] = useState<string[]>([]);
  const [csvStatusMsg, setCsvStatusMsg] = useState<string | null>(null);

  const handleCsvFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const decoded = decodeCsvBuffer(buf);
    const parsed = parseMaintenanceCsv(decoded.text);

    // Base64 encode Uint8Array safely
    let binary = '';
    for (let i = 0; i < buf.length; i += 1) {
      binary += String.fromCharCode(buf[i] ?? 0);
    }
    setCsvBase64(btoa(binary));
    setCsvEncoding(decoded.encoding);
    setCsvPreviewRows(parsed.rows);
    setCsvPreviewErrors(parsed.errors);
    setCsvStatusMsg(null);
  };

  const handleJsonFileImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text) as MaintenanceStore;
    await onImportStoreJson(parsed);
    setCsvStatusMsg('JSON バックアップからストアを復元しました。');
  };

  return (
    <section className="collapsible-card no-print">
      <button type="button" className="collapsible-header" onClick={onToggle}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Settings size={18} color="#475569" />
          車両管理・ソフトウェアバージョン・車両カスタマイズ・データ移行・設定
        </span>
        {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
      </button>

      {isOpen && (
        <div className="collapsible-body">
          <div className="tab-bar">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'vehicles' ? 'active' : ''}`}
              onClick={() => setActiveTab('vehicles')}
            >
              車両プロフィール
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'versions' ? 'active' : ''}`}
              onClick={() => setActiveTab('versions')}
            >
              <Cpu size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              ソフトウェアバージョン ({vehicleSystemVersions.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'customizations' ? 'active' : ''}`}
              onClick={() => setActiveTab('customizations')}
            >
              <Sliders size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              車両カスタマイズ ({vehicleCustomizations.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'data_settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('data_settings')}
            >
              データ移行・しきい値設定
            </button>
          </div>

          {activeTab === 'vehicles' && (
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                {selectedVehicle && (
                  <button
                    type="button"
                    className={`btn btn-sm ${vMode === 'edit' ? 'btn-primary' : ''}`}
                    onClick={() => loadVehicleForm(selectedVehicle, 'edit')}
                  >
                    選択中の車両を編集 ({selectedVehicle.name})
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${vMode === 'new' ? 'btn-primary' : ''}`}
                  onClick={() => loadVehicleForm(null, 'new')}
                >
                  <Plus size={14} />
                  新しい車両を追加
                </button>
              </div>

              <form onSubmit={handleVehicleSubmit}>
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">メーカー・車種（車両名） *</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="例: スバル クロストレック (S:HEV)"
                      value={vName}
                      onChange={(e) => setVName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">型式</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="例: 4BA-VN5"
                      value={vModelCode}
                      onChange={(e) => setVModelCode(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">型式指定番号 *</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="例: 19876"
                      value={vTypeDesig}
                      onChange={(e) => setVTypeDesig(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">類別区分番号 *</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="例: 1002"
                      value={vClassNum}
                      onChange={(e) => setVClassNum(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">車台番号 *</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="例: VN5-012345"
                      value={vChassis}
                      onChange={(e) => setVChassis(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">
                      初度登録年月日 (YYYY-MM-DD)
                      {vFirstRegDate || vFirstReg
                        ? ` → ${formatDateWithWareki(vFirstRegDate || vFirstReg)}`
                        : ''}
                    </label>
                    <input
                      type="date"
                      className="input"
                      value={vFirstRegDate}
                      onChange={(e) => {
                        setVFirstRegDate(e.target.value);
                        if (e.target.value) setVFirstReg(e.target.value.slice(0, 7));
                      }}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">ナンバー</label>
                    <input
                      type="text"
                      className="input"
                      value={vPlate}
                      onChange={(e) => setVPlate(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">総走行距離 ODO (km)</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={vOdo}
                      onChange={(e) => {
                        setVOdo(e.target.value);
                        if (e.target.value && !vOdoDate) {
                          setVOdoDate(getTodayIsoDate());
                        }
                      }}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">
                      ODO 確認日{vOdoDate ? ` → ${formatDateWithWareki(vOdoDate)}` : ''}
                    </label>
                    <input
                      type="date"
                      className="input"
                      value={vOdoDate}
                      onChange={(e) => setVOdoDate(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">
                      車検満了日{vInspDue ? ` → ${formatDateWithWareki(vInspDue)}` : ''}
                    </label>
                    <input
                      type="date"
                      className="input"
                      value={vInspDue}
                      onChange={(e) => setVInspDue(e.target.value)}
                    />
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: '1px solid #e2e8f0',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#334155' }}>
                      カスタム項目（アプライドモデル・コーションプレート等）
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        setVCustomFields((prev) => [
                          ...prev,
                          { id: crypto.randomUUID(), label: '', value: '' },
                        ])
                      }
                    >
                      <Plus size={14} /> カスタム項目を追加
                    </button>
                  </div>
                  {vCustomFields.length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 4px' }}>
                      アプライドモデル・オプションコード・外装色コード等を自由に追加できます。
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {vCustomFields.map((field) => (
                        <div key={field.id} className="custom-field-row">
                          <input
                            type="text"
                            className="input"
                            placeholder="項目名（例: アプライドモデル）"
                            value={field.label}
                            onChange={(e) =>
                              setVCustomFields((prev) =>
                                prev.map((f) =>
                                  f.id === field.id ? { ...f, label: e.target.value } : f,
                                ),
                              )
                            }
                          />
                          <input
                            type="text"
                            className="input"
                            placeholder="値（例: GUFC5DW（C型））"
                            value={field.value}
                            onChange={(e) =>
                              setVCustomFields((prev) =>
                                prev.map((f) =>
                                  f.id === field.id ? { ...f, value: e.target.value } : f,
                                ),
                              )
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-label="カスタム項目を削除"
                            onClick={() =>
                              setVCustomFields((prev) => prev.filter((f) => f.id !== field.id))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(vMode === 'new' || !selectedVehicle) && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={vApplyPresets}
                        onChange={(e) => setVApplyPresets(e.target.checked)}
                      />
                      <span style={{ fontSize: '0.85rem' }}>
                        代表的な整備項目プリセット（オイル・タイヤ・ワイパー部位別・撥水・点検等）を自動登録する
                      </span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={vApplySvPresets}
                        onChange={(e) => setVApplySvPresets(e.target.checked)}
                      />
                      <span style={{ fontSize: '0.85rem' }}>
                        ソフトウェアバージョン項目プリセット（CID・通常地図・アイサイトX
                        3D高精度地図等）を自動登録する
                      </span>
                    </label>
                  </div>
                )}

                <div
                  style={{
                    marginTop: 14,
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <div>
                    {vMode === 'edit' && selectedVehicle && (
                      <button
                        type="button"
                        className="btn btn-amber"
                        onClick={() => onDeleteVehicle(selectedVehicle)}
                      >
                        <Trash2 size={15} />
                        この車両を削除
                      </button>
                    )}
                  </div>
                  <button type="submit" className="btn btn-primary">
                    {vMode === 'new' || !selectedVehicle ? '車両を登録する' : '車両情報を更新する'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'versions' && (
            <div>
              {!selectedVehicle ? (
                <p style={{ color: '#64748b' }}>先に車両を登録してください。</p>
              ) : (
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      marginBottom: 12,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setSvModal({ isOpen: true, editing: null })}
                    >
                      <Plus size={14} /> バージョン項目を追加
                    </button>
                  </div>

                  {vehicleSystemVersions.length === 0 ? (
                    <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
                      ソフトウェアバージョン項目が登録されていません。「＋
                      バージョン項目を追加」から登録してください。
                    </p>
                  ) : (
                    <>
                      <div className="table-wrap">
                        <table className="maint-table">
                          <thead>
                            <tr>
                              <th>項目</th>
                              <th>現在バージョン</th>
                              <th>最終更新日</th>
                              <th>更新方法</th>
                              <th>確認画面パス</th>
                              <th>操作</th>
                            </tr>
                          </thead>
                          <tbody>
                            {vehicleSystemVersions.map((sv) => {
                              const label =
                                sv.category === 'custom'
                                  ? sv.name || SYSTEM_VERSION_CATEGORY_LABELS.custom
                                  : SYSTEM_VERSION_CATEGORY_LABELS[sv.category];
                              const performer =
                                sv.performer ??
                                (sv.shopName?.trim()
                                  ? 'shop'
                                  : sv.updateMethod?.trim() &&
                                      !/^(セルフ|OTA|Wi-Fi|USB|SD|自己)/i.test(
                                        sv.updateMethod.trim(),
                                      )
                                    ? 'shop'
                                    : sv.updateMethod?.trim()
                                      ? 'self'
                                      : null);
                              const shopLabel =
                                sv.shopName?.trim() ||
                                (performer === 'shop' ? sv.updateMethod?.trim() : '');
                              return (
                                <tr key={sv.id}>
                                  <td>
                                    <strong>{label}</strong>
                                  </td>
                                  <td>{sv.currentVersion || '—'}</td>
                                  <td>
                                    {sv.updatedDate ? formatDateWithWareki(sv.updatedDate) : '—'}
                                  </td>
                                  <td>
                                    {performer ? (
                                      <>
                                        <span className={`performer-badge ${performer}`}>
                                          {performer === 'self' ? 'セルフ' : '店舗'}
                                        </span>
                                        {shopLabel ? ` ${shopLabel}` : ''}
                                      </>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td style={{ fontSize: '0.78rem', color: '#475569' }}>
                                    {sv.menuPathHint || '—'}
                                  </td>
                                  <td>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => setSvModal({ isOpen: true, editing: sv })}
                                    >
                                      <Edit3 size={13} /> 編集
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* 狭幅コンパクトカードリスト (<= 1100px) */}
                      <div className="card-list-narrow">
                        {vehicleSystemVersions.map((sv) => {
                          const label =
                            sv.category === 'custom'
                              ? sv.name || SYSTEM_VERSION_CATEGORY_LABELS.custom
                              : SYSTEM_VERSION_CATEGORY_LABELS[sv.category];
                          const performer =
                            sv.performer ??
                            (sv.shopName?.trim()
                              ? 'shop'
                              : sv.updateMethod?.trim() &&
                                  !/^(セルフ|OTA|Wi-Fi|USB|SD|自己)/i.test(sv.updateMethod.trim())
                                ? 'shop'
                                : sv.updateMethod?.trim()
                                  ? 'self'
                                  : null);
                          const shopLabel =
                            sv.shopName?.trim() ||
                            (performer === 'shop' ? sv.updateMethod?.trim() : '');
                          return (
                            <article key={sv.id} className="narrow-card ok">
                              <div className="narrow-card-head">
                                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{label}</div>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => setSvModal({ isOpen: true, editing: sv })}
                                >
                                  <Edit3 size={13} /> 編集
                                </button>
                              </div>

                              <div className="narrow-card-grid">
                                <div className="narrow-card-kv">
                                  <span className="narrow-card-label">現在バージョン</span>
                                  <span className="narrow-card-val">
                                    {sv.currentVersion || '—'}
                                  </span>
                                </div>
                                <div className="narrow-card-kv">
                                  <span className="narrow-card-label">最終更新日</span>
                                  <span className="narrow-card-val">
                                    {sv.updatedDate ? formatDateWithWareki(sv.updatedDate) : '—'}
                                  </span>
                                </div>
                                <div className="narrow-card-kv">
                                  <span className="narrow-card-label">更新方法</span>
                                  <span className="narrow-card-val">
                                    {performer ? (
                                      <>
                                        <span className={`performer-badge ${performer}`}>
                                          {performer === 'self' ? 'セルフ' : '店舗'}
                                        </span>
                                        {shopLabel ? ` ${shopLabel}` : ''}
                                      </>
                                    ) : (
                                      '—'
                                    )}
                                  </span>
                                </div>
                                <div className="narrow-card-kv">
                                  <span className="narrow-card-label">確認画面パス</span>
                                  <span className="narrow-card-val" style={{ color: '#475569' }}>
                                    {sv.menuPathHint || '—'}
                                  </span>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'customizations' && (
            <div>
              {!selectedVehicle ? (
                <p style={{ color: '#64748b' }}>先に車両を登録してください。</p>
              ) : (
                <>
                  <div className="filter-bar" style={{ marginBottom: 12 }}>
                    <input
                      type="text"
                      className="input filter-search"
                      placeholder="カスタマイズ項目名・機能で検索..."
                      value={custSearch}
                      onChange={(e) => setCustSearch(e.target.value)}
                    />
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={custChangedOnly}
                        onChange={(e) => setCustChangedOnly(e.target.checked)}
                      />
                      初期設定から変更した項目のみ
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => setCustModal({ isOpen: true, editing: null })}
                    >
                      <Plus size={14} /> カスタマイズ項目を追加
                    </button>
                  </div>

                  {vehicleCustomizations.length === 0 ? (
                    <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
                      カスタマイズ設定項目が登録されていません。「＋
                      カスタマイズ項目を追加」から登録してください。
                    </p>
                  ) : (
                    (() => {
                      const filteredCustomizations = vehicleCustomizations.filter((c) => {
                        if (custChangedOnly && c.currentValue === c.defaultValue) return false;
                        const q = custSearch.trim().toLowerCase();
                        if (!q) return true;
                        return [c.name, c.category, c.description ?? '', c.currentValue]
                          .join(' ')
                          .toLowerCase()
                          .includes(q);
                      });

                      if (filteredCustomizations.length === 0) {
                        return (
                          <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
                            条件に一致するカスタマイズ項目がありません。
                          </p>
                        );
                      }

                      return (
                        <>
                          <div className="table-wrap">
                            <table className="maint-table">
                              <thead>
                                <tr>
                                  <th>項目名 / 機能</th>
                                  <th>変更場所</th>
                                  <th>選択肢 / 初期設定</th>
                                  <th>現在の設定状態</th>
                                  <th>操作</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filteredCustomizations.map((c) => {
                                  const isChanged =
                                    c.defaultValue !== '' && c.currentValue !== c.defaultValue;
                                  return (
                                    <tr
                                      key={c.id}
                                      className={isChanged ? 'maint-row due_soon' : ''}
                                    >
                                      <td>
                                        <strong>{c.name}</strong>
                                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                          {c.category}
                                          {c.description ? ` — ${c.description}` : ''}
                                        </div>
                                      </td>
                                      <td>
                                        <span
                                          className={`performer-badge ${c.scope === 'dealer' ? 'shop' : 'self'}`}
                                        >
                                          {c.scope === 'cid'
                                            ? 'CID設定'
                                            : c.scope === 'dealer'
                                              ? '販売店のみ'
                                              : 'CID / 販売店'}
                                        </span>
                                      </td>
                                      <td style={{ fontSize: '0.8rem' }}>
                                        <div>選択肢: {c.availableOptions || '—'}</div>
                                        <div style={{ color: '#64748b' }}>
                                          初期: {c.defaultValue || '—'}
                                        </div>
                                      </td>
                                      <td>
                                        <span>{c.currentValue || '—'}</span>
                                        {isChanged && (
                                          <span
                                            className="status-badge due_soon"
                                            style={{ marginLeft: 8 }}
                                          >
                                            変更済
                                          </span>
                                        )}
                                      </td>
                                      <td>
                                        <button
                                          type="button"
                                          className="btn btn-sm"
                                          onClick={() => setCustModal({ isOpen: true, editing: c })}
                                        >
                                          <Edit3 size={13} /> 編集
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {/* 狭幅コンパクトカードリスト (<= 1100px) */}
                          <div className="card-list-narrow">
                            {filteredCustomizations.map((c) => {
                              const isChanged =
                                c.defaultValue !== '' && c.currentValue !== c.defaultValue;
                              return (
                                <article
                                  key={c.id}
                                  className={`narrow-card ${isChanged ? 'due_soon' : 'ok'}`}
                                >
                                  <div className="narrow-card-head">
                                    <div>
                                      <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                                        {c.name}
                                      </div>
                                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                        {c.category}
                                        {c.description ? ` — ${c.description}` : ''}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => setCustModal({ isOpen: true, editing: c })}
                                    >
                                      <Edit3 size={13} /> 編集
                                    </button>
                                  </div>

                                  <div className="narrow-card-grid">
                                    <div className="narrow-card-kv">
                                      <span className="narrow-card-label">現在の設定状態</span>
                                      <span className="narrow-card-val">
                                        {c.currentValue || '—'}
                                        {isChanged && (
                                          <span
                                            className="status-badge due_soon"
                                            style={{ marginLeft: 8 }}
                                          >
                                            変更済
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                    <div className="narrow-card-kv">
                                      <span className="narrow-card-label">変更場所</span>
                                      <span className="narrow-card-val">
                                        <span
                                          className={`performer-badge ${c.scope === 'dealer' ? 'shop' : 'self'}`}
                                        >
                                          {c.scope === 'cid'
                                            ? 'CID設定'
                                            : c.scope === 'dealer'
                                              ? '販売店のみ'
                                              : 'CID / 販売店'}
                                        </span>
                                      </span>
                                    </div>
                                    <div className="narrow-card-kv">
                                      <span className="narrow-card-label">選択肢</span>
                                      <span className="narrow-card-val">
                                        {c.availableOptions || '—'}
                                      </span>
                                    </div>
                                    <div className="narrow-card-kv">
                                      <span className="narrow-card-label">初期設定</span>
                                      <span
                                        className="narrow-card-val"
                                        style={{ color: '#64748b' }}
                                      >
                                        {c.defaultValue || '—'}
                                      </span>
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'data_settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* しきい値設定 */}
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>
                  まもなく時期（青ハイライト）判定しきい値
                </h3>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div className="form-field" style={{ width: 160 }}>
                    <label className="form-label">残日数しきい値 (日)</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={dueSoonDays}
                      onChange={(e) => setDueSoonDays(e.target.value)}
                    />
                  </div>
                  <div className="form-field" style={{ width: 160 }}>
                    <label className="form-label">残距離しきい値 (km)</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={dueSoonKm}
                      onChange={(e) => setDueSoonKm(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      onUpdateSettings({
                        dueSoonDays: Number(dueSoonDays),
                        dueSoonKm: Number(dueSoonKm),
                      })
                    }
                  >
                    しきい値を保存
                  </button>
                </div>
              </div>

              {/* CSV / JSON エクスポート・バックアップ */}
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>
                  エクスポート & バックアップ
                </h3>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={!selectedVehicle}
                    onClick={() => {
                      if (!selectedVehicle) return;
                      const csv = exportItemsToCsv(
                        vehicleItems,
                        vehicleRecords,
                        selectedVehicle,
                        store.settings,
                      );
                      downloadTextFile(`${selectedVehicle.name}_整備項目一覧.csv`, csv);
                    }}
                  >
                    <Download size={15} />
                    整備項目 CSV 出力
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={!selectedVehicle}
                    onClick={() => {
                      if (!selectedVehicle) return;
                      const csv = exportRecordsToCsv(vehicleRecords, vehicleItems);
                      downloadTextFile(`${selectedVehicle.name}_整備履歴一覧.csv`, csv);
                    }}
                  >
                    <Download size={15} />
                    整備履歴 CSV 出力
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      downloadTextFile(
                        'maintenance-backup.json',
                        JSON.stringify(store, null, 2),
                        'application/json',
                      )
                    }
                  >
                    <Download size={15} />
                    全データ JSON バックアップ
                  </button>
                  <label className="btn" style={{ cursor: 'pointer' }}>
                    <Upload size={15} />
                    JSON バックアップ復元
                    <input
                      type="file"
                      accept=".json,application/json"
                      style={{ display: 'none' }}
                      onChange={handleJsonFileImport}
                    />
                  </label>
                </div>
              </div>

              {/* CSV インポート (Shift-JIS / UTF-8 自動判別＆プレビュー) */}
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>
                  CSV インポート（UTF-8 / Shift-JIS 自動判別）
                </h3>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    disabled={!selectedVehicle}
                    onChange={handleCsvFileChange}
                  />
                  {csvBase64 && selectedVehicle && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={async () => {
                        const res = await onImportCsv({
                          vehicleId: selectedVehicle.id,
                          bytesBase64: csvBase64,
                        });
                        setCsvStatusMsg(
                          `取込完了（文字コード: ${res.encoding}）: 項目 ${res.createdItems}件・記録 ${res.createdRecords}件を追加しました。`,
                        );
                        setCsvBase64(null);
                        setCsvPreviewRows([]);
                      }}
                    >
                      プレビュー内容を取り込む ({csvPreviewRows.length}件)
                    </button>
                  )}
                </div>

                {csvEncoding && (
                  <p style={{ fontSize: '0.82rem', color: '#475569', marginTop: 6 }}>
                    検出文字コード: <strong>{csvEncoding}</strong> ／ 有効行:{' '}
                    {csvPreviewRows.length}件
                  </p>
                )}

                {csvPreviewErrors.length > 0 && (
                  <div style={{ fontSize: '0.8rem', color: '#b45309', marginTop: 6 }}>
                    {csvPreviewErrors.slice(0, 5).map((err, idx) => (
                      <div key={idx}>{err}</div>
                    ))}
                  </div>
                )}

                {csvStatusMsg && (
                  <p style={{ fontSize: '0.85rem', color: '#047857', marginTop: 6 }}>
                    {csvStatusMsg}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {svModal.isOpen && selectedVehicle && (
        <SystemVersionModal
          key={svModal.editing?.id ?? 'new'}
          isOpen={svModal.isOpen}
          editingEntry={svModal.editing}
          shopSuggestions={shopSuggestions}
          onClose={() => setSvModal({ isOpen: false, editing: null })}
          onSubmit={async ({ entryId, ...rest }) => {
            if (entryId) {
              await onUpdateSystemVersion(entryId, rest);
            } else {
              await onAddSystemVersion({
                vehicleId: selectedVehicle.id,
                ...rest,
              });
            }
          }}
          onRequestDelete={(entry) => {
            setSvModal({ isOpen: false, editing: null });
            onDeleteSystemVersion(entry);
          }}
        />
      )}

      {custModal.isOpen && selectedVehicle && (
        <CustomizationModal
          key={custModal.editing?.id ?? 'new'}
          isOpen={custModal.isOpen}
          editingEntry={custModal.editing}
          onClose={() => setCustModal({ isOpen: false, editing: null })}
          onSubmit={async ({ entryId, ...rest }) => {
            if (entryId) {
              await onUpdateCustomization(entryId, rest);
            } else {
              await onAddCustomization({
                vehicleId: selectedVehicle.id,
                ...rest,
              });
            }
          }}
          onRequestDelete={(entry) => {
            setCustModal({ isOpen: false, editing: null });
            onDeleteCustomization(entry);
          }}
        />
      )}
    </section>
  );
}
