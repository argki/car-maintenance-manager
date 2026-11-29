import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_CATEGORY_ORDER,
  SYSTEM_VERSION_CATEGORY_LABELS,
} from '../../shared/presets.js';
import { getTodayIsoDate } from '../../shared/status.js';
import { formatDateWithWareki } from '../../shared/wareki.js';
import type {
  CustomizationScope,
  MaintenanceCategory,
  MaintenanceItem,
  MaintenanceRecord,
  PerformerType,
  SystemVersionCategory,
  SystemVersionEntry,
  VehicleCustomizationSetting,
} from '../../shared/types.js';

function sanitizeDigitsInput(raw: string): string {
  const half = raw.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  return half.replace(/[^\d]/g, '');
}

function useEscClose(isOpen: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);
}

/* --- メンテ記録 登録/編集モーダル --- */
interface RecordModalProps {
  isOpen: boolean;
  items: MaintenanceItem[];
  initialItemId?: string;
  editingRecord?: MaintenanceRecord | null;
  shopSuggestions?: string[];
  partSuggestionsByItem?: Record<string, string[]>;
  actionSuggestions?: string[];
  onClose: () => void;
  onSubmit: (payload: {
    recordId?: string;
    itemId: string;
    performedAt: string;
    performer: PerformerType;
    shopName?: string;
    actionType: string;
    partUsed?: string;
    odometerKm: number | null;
    partsCostYen: number | null;
    laborCostYen: number | null;
    costYen: number | null;
    notes?: string;
    updateInstalledPart: boolean;
    updateVehicleOdometer: boolean;
  }) => Promise<void>;
}

export function RecordModal({
  isOpen,
  items,
  initialItemId,
  editingRecord,
  shopSuggestions = [],
  partSuggestionsByItem = {},
  actionSuggestions = [],
  onClose,
  onSubmit,
}: RecordModalProps) {
  useEscClose(isOpen, onClose);

  const [itemId, setItemId] = useState(
    editingRecord?.itemId ?? initialItemId ?? items[0]?.id ?? '',
  );
  const initialSelectedItem = items.find((i) => i.id === itemId);
  const [performedAt, setPerformedAt] = useState(editingRecord?.performedAt ?? getTodayIsoDate());
  const [performer, setPerformer] = useState<PerformerType>(editingRecord?.performer ?? 'self');
  const [shopName, setShopName] = useState(editingRecord?.shopName ?? '');
  const [actionType, setActionType] = useState(editingRecord?.actionType ?? '交換');
  const [partUsed, setPartUsed] = useState(
    editingRecord?.partUsed ?? initialSelectedItem?.plannedPart ?? '',
  );
  const [odometerKm, setOdometerKm] = useState(
    editingRecord?.odometerKm != null ? String(editingRecord.odometerKm) : '',
  );
  const [partsCostYen, setPartsCostYen] = useState(
    editingRecord?.partsCostYen != null ? String(editingRecord.partsCostYen) : '',
  );
  const [laborCostYen, setLaborCostYen] = useState(
    editingRecord?.laborCostYen != null ? String(editingRecord.laborCostYen) : '',
  );
  const [costYen, setCostYen] = useState(
    editingRecord?.costYen != null ? String(editingRecord.costYen) : '',
  );
  const [notes, setNotes] = useState(editingRecord?.notes ?? '');
  const [updateInstalledPart, setUpdateInstalledPart] = useState(true);
  const [updateVehicleOdometer, setUpdateVehicleOdometer] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const hasBreakdown = partsCostYen.trim() !== '' || laborCostYen.trim() !== '';
  const computedTotalCost = hasBreakdown
    ? (partsCostYen.trim() ? Number(partsCostYen) : 0) +
      (laborCostYen.trim() ? Number(laborCostYen) : 0)
    : costYen.trim()
      ? Number(costYen)
      : null;

  const isFutureDate = performedAt >= getTodayIsoDate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemId || !performedAt || !actionType.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        recordId: editingRecord?.id,
        itemId,
        performedAt,
        performer,
        shopName: performer === 'shop' ? shopName : undefined,
        actionType: actionType.trim(),
        partUsed: partUsed.trim() || undefined,
        odometerKm: odometerKm.trim() ? Number(odometerKm) : null,
        partsCostYen: partsCostYen.trim() ? Number(partsCostYen) : null,
        laborCostYen: laborCostYen.trim() ? Number(laborCostYen) : null,
        costYen: computedTotalCost,
        notes: notes.trim() || undefined,
        updateInstalledPart,
        updateVehicleOdometer,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingRecord ? 'メンテナンス記録を編集' : 'メンテナンス記録を登録'}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {isFutureDate && (
            <div className="notice-banner" style={{ marginBottom: 12 }}>
              <span>
                当日以降の日付が指定されているため「今後の予定（未実施）」として登録されます。現在の製品・型番は変更されず、予定の製品・型番へ反映されます。
              </span>
            </div>
          )}
          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label">整備項目 *</label>
              <select
                className="select"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                disabled={Boolean(editingRecord)}
                required
              >
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}（{MAINTENANCE_CATEGORY_LABELS[it.category]}）
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">実施日 *</label>
              <input
                type="date"
                className="input"
                value={performedAt}
                onChange={(e) => setPerformedAt(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label">実施区分 *</label>
              <select
                className="select"
                value={performer}
                onChange={(e) => setPerformer(e.target.value as PerformerType)}
              >
                <option value="self">セルフ (DIY)</option>
                <option value="shop">店舗・ディーラー</option>
              </select>
            </div>

            {performer === 'shop' && (
              <div className="form-field full">
                <label className="form-label">店舗名（過去の店舗から補完可）</label>
                <input
                  type="text"
                  className="input"
                  list="record-shop-suggestions"
                  placeholder="例: スバルディーラー / オートバックス"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
                <datalist id="record-shop-suggestions">
                  {shopSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            )}

            <div className="form-field">
              <label className="form-label">作業種別 *</label>
              <input
                type="text"
                className="input"
                list="record-action-suggestions"
                placeholder="交換 / 補充 / 点検 / 施工 / フォーマット"
                value={actionType}
                onChange={(e) => setActionType(e.target.value)}
                required
              />
              <datalist id="record-action-suggestions">
                {actionSuggestions.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>

            <div className="form-field">
              <label className="form-label">使用した製品・型番（過去の履歴から補完可）</label>
              <input
                type="text"
                className="input"
                list="record-part-suggestions"
                placeholder="例: モービル1 0W-18 / PIAA WMR650"
                value={partUsed}
                onChange={(e) => setPartUsed(e.target.value)}
              />
              <datalist id="record-part-suggestions">
                {(partSuggestionsByItem[itemId] ?? []).map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div className="form-field">
              <label className="form-label">実施時走行距離 (km)</label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                placeholder="例: 12000"
                value={odometerKm}
                onChange={(e) => setOdometerKm(sanitizeDigitsInput(e.target.value))}
              />
            </div>

            <div className="form-field">
              <label className="form-label">部品代 (円)</label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                placeholder="例: 12,800（カンマ自動除去）"
                value={partsCostYen}
                onChange={(e) => setPartsCostYen(sanitizeDigitsInput(e.target.value))}
              />
            </div>

            <div className="form-field">
              <label className="form-label">技術料・工賃 (円)</label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                placeholder="例: 3,300（カンマ自動除去）"
                value={laborCostYen}
                onChange={(e) => setLaborCostYen(sanitizeDigitsInput(e.target.value))}
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                合計費用 (円){hasBreakdown ? '（部品代＋技術料から自動計算）' : ''}
              </label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                value={hasBreakdown ? String(computedTotalCost ?? 0) : costYen}
                readOnly={hasBreakdown}
                style={hasBreakdown ? { background: '#f8fafc', fontWeight: 700 } : undefined}
                onChange={(e) => setCostYen(sanitizeDigitsInput(e.target.value))}
              />
            </div>

            <div className="form-field full">
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={updateInstalledPart}
                  onChange={(e) => setUpdateInstalledPart(e.target.checked)}
                />
                <span style={{ fontSize: '0.85rem' }}>
                  {isFutureDate
                    ? '使用型番を項目の「次回の予定製品・型番」へ反映する'
                    : '使用型番を「現在の製品・型番」へ反映し、予定製品・型番を完了（クリア）する'}
                </span>
              </label>
              {!editingRecord && !isFutureDate && (
                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 4 }}
                >
                  <input
                    type="checkbox"
                    checked={updateVehicleOdometer}
                    onChange={(e) => setUpdateVehicleOdometer(e.target.checked)}
                  />
                  <span style={{ fontSize: '0.85rem' }}>
                    車両の現在 ODO がこの値より小さい場合は最新化する
                  </span>
                </label>
              )}
            </div>

            <div className="form-field full">
              <label className="form-label">メモ</label>
              <textarea
                className="textarea"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              キャンセル
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? '保存中...' : '保存する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* --- 整備項目 追加/編集モーダル --- */
interface ItemModalProps {
  isOpen: boolean;
  editingItem?: MaintenanceItem | null;
  initialDraft?: Partial<MaintenanceItem> | null;
  partSuggestions?: string[];
  onClose: () => void;
  onSubmit: (payload: {
    itemId?: string;
    name: string;
    category: MaintenanceCategory;
    oemSpec: string;
    installedPart: string;
    plannedPart?: string;
    intervalMonths: number | null;
    intervalKm: number | null;
    kmTrackingMode: 'vehicle_odo' | 'active_usage';
    manualNextDueDate: string | null;
    manualNextDueKm: number | null;
    useFirstRegistrationAsBaseline: boolean;
    archived: boolean;
    notes?: string;
  }) => Promise<void>;
  onRequestDelete?: (item: MaintenanceItem) => void;
}

export function ItemModal({
  isOpen,
  editingItem,
  initialDraft,
  partSuggestions = [],
  onClose,
  onSubmit,
  onRequestDelete,
}: ItemModalProps) {
  useEscClose(isOpen, onClose);

  const seed = editingItem ?? initialDraft ?? null;
  const [name, setName] = useState(seed?.name ?? '');
  const [category, setCategory] = useState<MaintenanceCategory>(seed?.category ?? 'other');
  const [oemSpec, setOemSpec] = useState(seed?.oemSpec ?? '');
  const [installedPart, setInstalledPart] = useState(seed?.installedPart ?? '');
  const [plannedPart, setPlannedPart] = useState(seed?.plannedPart ?? '');
  const [intervalMonths, setIntervalMonths] = useState(
    seed?.intervalMonths != null ? String(seed.intervalMonths) : '',
  );
  const [intervalKm, setIntervalKm] = useState(
    seed?.intervalKm != null ? String(seed.intervalKm) : '',
  );
  const [kmTrackingMode, setKmTrackingMode] = useState<'vehicle_odo' | 'active_usage'>(
    seed?.kmTrackingMode ?? 'vehicle_odo',
  );
  const [manualNextDueDate, setManualNextDueDate] = useState(seed?.manualNextDueDate ?? '');
  const [manualNextDueKm, setManualNextDueKm] = useState(
    seed?.manualNextDueKm != null ? String(seed.manualNextDueKm) : '',
  );
  const [useFirstRegistrationAsBaseline, setUseFirstRegistrationAsBaseline] = useState(
    seed?.useFirstRegistrationAsBaseline ?? true,
  );
  const [archived, setArchived] = useState(seed?.archived ?? false);
  const [notes, setNotes] = useState(seed?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        itemId: editingItem?.id,
        name: name.trim(),
        category,
        oemSpec: oemSpec.trim(),
        installedPart: installedPart.trim(),
        plannedPart: plannedPart.trim() || undefined,
        intervalMonths: intervalMonths.trim() ? Number(intervalMonths) : null,
        intervalKm: intervalKm.trim() ? Number(intervalKm) : null,
        kmTrackingMode,
        manualNextDueDate: manualNextDueDate.trim() || null,
        manualNextDueKm: manualNextDueKm.trim() ? Number(manualNextDueKm) : null,
        useFirstRegistrationAsBaseline,
        archived,
        notes: notes.trim() || undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingItem ? '整備項目を編集' : '整備項目を追加'}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">項目名 *</label>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label">カテゴリ *</label>
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}
              >
                {MAINTENANCE_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {MAINTENANCE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">純正規格 (OEM Spec)</label>
              <input
                type="text"
                className="input"
                placeholder="例: 0W-18 / API SP / 4.2L"
                value={oemSpec}
                onChange={(e) => setOemSpec(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <label className="form-label">現在の製品・型番</label>
              <input
                type="text"
                className="input"
                list="item-part-suggestions"
                placeholder="例: モービル1 0W-18"
                value={installedPart}
                onChange={(e) => setInstalledPart(e.target.value)}
              />
              <datalist id="item-part-suggestions">
                {partSuggestions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div className="form-field full">
              <label className="form-label">
                次回の予定製品・型番（未実施だが購入済み／予定が決まっている場合）
              </label>
              <input
                type="text"
                className="input"
                list="item-part-suggestions"
                placeholder="例: BLIZZAK VRX3 / WEDS LEONIS"
                value={plannedPart}
                onChange={(e) => setPlannedPart(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label">推奨周期（月数）</label>
              <input
                type="number"
                className="input"
                min={1}
                placeholder="例: 6"
                value={intervalMonths}
                onChange={(e) => setIntervalMonths(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label">推奨周期（走行距離 km）</label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                placeholder="例: 5000"
                value={intervalKm}
                onChange={(e) => setIntervalKm(sanitizeDigitsInput(e.target.value))}
              />
            </div>

            <div className="form-field full">
              <label className="form-label">
                走行距離のカウント方法（季節タイヤ等の脱着品向け）
              </label>
              <select
                className="select"
                value={kmTrackingMode}
                onChange={(e) =>
                  setKmTrackingMode(e.target.value as 'vehicle_odo' | 'active_usage')
                }
              >
                <option value="vehicle_odo">
                  車両の総走行距離 (ODO) 基準（オイル等の通常項目）
                </option>
                <option value="active_usage">
                  装着〜取り外し区間の実走行距離のみカウント（夏・冬タイヤ向け）
                </option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">手動の次回予定日（上書き）</label>
              <input
                type="date"
                className="input"
                value={manualNextDueDate}
                onChange={(e) => setManualNextDueDate(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label">手動の次回予定 km（上書き）</label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                value={manualNextDueKm}
                onChange={(e) => setManualNextDueKm(sanitizeDigitsInput(e.target.value))}
              />
            </div>

            <div className="form-field full">
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={useFirstRegistrationAsBaseline}
                  onChange={(e) => setUseFirstRegistrationAsBaseline(e.target.checked)}
                />
                <span style={{ fontSize: '0.85rem' }}>
                  整備記録が未登録のとき、車両の初度登録年月日を初回基準日として扱う
                </span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <input
                  type="checkbox"
                  checked={archived}
                  onChange={(e) => setArchived(e.target.checked)}
                />
                <span style={{ fontSize: '0.85rem' }}>
                  アーカイブ（季節外タイヤ・一時管理対象外）にする
                </span>
              </label>
            </div>

            <div className="form-field full">
              <label className="form-label">メモ</label>
              <textarea
                className="textarea"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
            <div>
              {editingItem && onRequestDelete && (
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => onRequestDelete(editingItem)}
                >
                  <Trash2 size={15} />
                  この項目を削除
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                キャンセル
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? '保存中...' : '保存する'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* --- 過去履歴タイムラインモーダル --- */
interface HistoryModalProps {
  item: MaintenanceItem | null;
  records: MaintenanceRecord[];
  onClose: () => void;
  onAddRecord: (itemId: string) => void;
  onEditRecord: (record: MaintenanceRecord) => void;
  onDeleteRecord: (record: MaintenanceRecord) => void;
}

export function HistoryModal({
  item,
  records,
  onClose,
  onAddRecord,
  onEditRecord,
  onDeleteRecord,
}: HistoryModalProps) {
  useEscClose(Boolean(item), onClose);

  if (!item) return null;

  const sorted = records
    .filter((r) => r.itemId === item.id)
    .sort((a, b) => b.performedAt.localeCompare(a.performedAt));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{item.name} の整備履歴</h2>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              純正規格: {item.oemSpec || '—'} ／ 現在の製品・型番: {item.installedPart || '未登録'}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              onClose();
              onAddRecord(item.id);
            }}
          >
            ＋ この項目に記録を追加
          </button>
        </div>

        {sorted.length === 0 ? (
          <p style={{ color: '#64748b', textAlign: 'center', padding: '16px 0' }}>
            まだ整備履歴が登録されていません。
          </p>
        ) : (
          <div className="timeline">
            {sorted.map((rec) => {
              const isFuture = rec.performedAt >= getTodayIsoDate();
              return (
                <div
                  key={rec.id}
                  className="timeline-item"
                  style={
                    isFuture ? { borderLeftColor: '#2563eb', background: '#eff6ff' } : undefined
                  }
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>{formatDateWithWareki(rec.performedAt)}</strong>
                      {isFuture && <span className="status-badge due_soon">今後の予定</span>}
                      <span className={`performer-badge ${rec.performer}`}>
                        {rec.performer === 'self' ? 'セルフ' : '店舗'}
                      </span>
                      {rec.shopName && (
                        <span style={{ fontSize: '0.82rem', color: '#475569' }}>
                          {rec.shopName}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onEditRecord(rec)}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onDeleteRecord(rec)}
                      >
                        削除
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.86rem', marginTop: 6 }}>
                    <span>作業: {rec.actionType}</span>
                    {rec.partUsed && <span> ／ 型番: {rec.partUsed}</span>}
                    {rec.odometerKm != null && (
                      <span> ／ ODO: {rec.odometerKm.toLocaleString()} km</span>
                    )}
                    {rec.costYen != null && (
                      <span>
                        {' '}
                        ／ 費用: ¥{rec.costYen.toLocaleString()}
                        {(rec.partsCostYen != null || rec.laborCostYen != null) &&
                          `（部品 ¥${(rec.partsCostYen ?? 0).toLocaleString()} / 技術料 ¥${(rec.laborCostYen ?? 0).toLocaleString()}）`}
                      </span>
                    )}
                  </div>
                  {rec.notes && (
                    <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 4 }}>
                      {rec.notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* --- 誤操作防止 削除確認ダイアログ --- */
interface ConfirmDeleteModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDeleteModal({
  isOpen,
  title,
  description,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEscClose(isOpen, onCancel);
  const [deleting, setDeleting] = useState(false);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="btn btn-sm" onClick={onCancel} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: '0.9rem' }}>{description}</p>
        <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
          ※ 削除後もヘッダーの「戻す (Undo)」で直前の状態へ復元できます。
        </p>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onCancel}>
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-amber"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await onConfirm();
                onCancel();
              } finally {
                setDeleting(false);
              }
            }}
          >
            {deleting ? '削除中...' : '削除を実行'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* --- ソフトウェアバージョン 追加/編集モーダル --- */
interface SystemVersionModalProps {
  isOpen: boolean;
  editingEntry?: SystemVersionEntry | null;
  shopSuggestions?: string[];
  onClose: () => void;
  onSubmit: (payload: {
    entryId?: string;
    category: SystemVersionCategory;
    name: string;
    currentVersion: string;
    previousVersion?: string;
    updatedDate?: string;
    performer: PerformerType;
    shopName?: string;
    updateMethod?: string;
    costYen?: number | null;
    menuPathHint?: string;
    notes?: string;
  }) => Promise<void>;
  onRequestDelete?: (entry: SystemVersionEntry) => void;
}

function inferSystemVersionPerformer(entry?: SystemVersionEntry | null): {
  performer: PerformerType;
  shopName: string;
} {
  if (!entry) return { performer: 'self', shopName: '' };
  if (entry.performer) {
    return { performer: entry.performer, shopName: entry.shopName ?? '' };
  }
  if (entry.shopName?.trim()) {
    return { performer: 'shop', shopName: entry.shopName.trim() };
  }
  const method = entry.updateMethod?.trim() ?? '';
  if (!method || /^(セルフ|OTA|Wi-Fi|USB|SD|自己)/i.test(method)) {
    return { performer: 'self', shopName: '' };
  }
  return { performer: 'shop', shopName: method };
}

export function SystemVersionModal({
  isOpen,
  editingEntry,
  shopSuggestions = [],
  onClose,
  onSubmit,
  onRequestDelete,
}: SystemVersionModalProps) {
  useEscClose(isOpen, onClose);

  const initialPerformer = inferSystemVersionPerformer(editingEntry);
  const [category, setCategory] = useState<SystemVersionCategory>(
    editingEntry?.category ?? 'cid_firmware',
  );
  const [name, setName] = useState(editingEntry?.name ?? '');
  const [currentVersion, setCurrentVersion] = useState(editingEntry?.currentVersion ?? '');
  const [previousVersion, setPreviousVersion] = useState(editingEntry?.previousVersion ?? '');
  const [updatedDate, setUpdatedDate] = useState(editingEntry?.updatedDate ?? '');
  const [performer, setPerformer] = useState<PerformerType>(initialPerformer.performer);
  const [shopName, setShopName] = useState(initialPerformer.shopName);
  const [costYen, setCostYen] = useState(
    editingEntry?.costYen != null ? String(editingEntry.costYen) : '',
  );
  const [menuPathHint, setMenuPathHint] = useState(editingEntry?.menuPathHint ?? '');
  const [notes, setNotes] = useState(editingEntry?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const effectiveName =
      category === 'custom' ? name.trim() : SYSTEM_VERSION_CATEGORY_LABELS[category];
    if (!effectiveName) return;
    const trimmedShop = performer === 'shop' ? shopName.trim() : '';
    setSubmitting(true);
    try {
      await onSubmit({
        entryId: editingEntry?.id,
        category,
        name: effectiveName,
        currentVersion: currentVersion.trim(),
        previousVersion: previousVersion.trim() || undefined,
        updatedDate: updatedDate.trim() || undefined,
        performer,
        shopName: trimmedShop || undefined,
        updateMethod: performer === 'shop' ? trimmedShop || '店舗' : 'セルフ',
        costYen: costYen.trim() ? Number(costYen) : null,
        menuPathHint: menuPathHint.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingEntry ? 'ソフトウェアバージョンを編集' : 'ソフトウェアバージョンを追加'}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">種別</label>
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as SystemVersionCategory)}
              >
                {(Object.keys(SYSTEM_VERSION_CATEGORY_LABELS) as SystemVersionCategory[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {SYSTEM_VERSION_CATEGORY_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
            </div>
            {category === 'custom' && (
              <div className="form-field">
                <label className="form-label">項目名 *</label>
                <input
                  type="text"
                  className="input"
                  placeholder="例: ドライブレコーダー ファームウェア"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}
            <div className="form-field">
              <label className="form-label">現在バージョン</label>
              <input
                type="text"
                className="input"
                placeholder="例: 2026-Q3 / Ver.1.23"
                value={currentVersion}
                onChange={(e) => setCurrentVersion(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">前回バージョン</label>
              <input
                type="text"
                className="input"
                value={previousVersion}
                onChange={(e) => setPreviousVersion(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">最終更新日</label>
              <input
                type="date"
                className="input"
                value={updatedDate}
                onChange={(e) => setUpdatedDate(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">更新方法</label>
              <select
                className="select"
                value={performer}
                onChange={(e) => setPerformer(e.target.value as PerformerType)}
              >
                <option value="self">セルフ（OTA / USB / 自分で実施）</option>
                <option value="shop">店舗（ディーラー・ショップ等）</option>
              </select>
            </div>
            {performer === 'shop' && (
              <div className="form-field full">
                <label className="form-label">店舗名（過去の店舗から補完可）</label>
                <input
                  type="text"
                  className="input"
                  list="sv-shop-suggestions"
                  placeholder="例: スバルディーラー / オートバックス"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
                <datalist id="sv-shop-suggestions">
                  {shopSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            )}
            <div className="form-field">
              <label className="form-label">更新費用 (円)</label>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                value={costYen}
                onChange={(e) => setCostYen(sanitizeDigitsInput(e.target.value))}
              />
            </div>
            <div className="form-field">
              <label className="form-label">確認画面パス</label>
              <input
                type="text"
                className="input"
                placeholder="例: 設定 > 車両 > 3D高精度地図データ"
                value={menuPathHint}
                onChange={(e) => setMenuPathHint(e.target.value)}
              />
            </div>
            <div className="form-field full">
              <label className="form-label">メモ</label>
              <textarea
                className="textarea"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
            <div>
              {editingEntry && onRequestDelete && (
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => onRequestDelete(editingEntry)}
                >
                  <Trash2 size={15} />
                  この項目を削除
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                キャンセル
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? '保存中...' : '保存する'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* --- 車両カスタマイズ設定 追加/編集モーダル --- */
interface CustomizationModalProps {
  isOpen: boolean;
  editingEntry?: VehicleCustomizationSetting | null;
  onClose: () => void;
  onSubmit: (payload: {
    entryId?: string;
    category: string;
    name: string;
    description?: string;
    availableOptions: string;
    defaultValue: string;
    currentValue: string;
    scope: CustomizationScope;
    notes?: string;
  }) => Promise<void>;
  onRequestDelete?: (entry: VehicleCustomizationSetting) => void;
}

export function CustomizationModal({
  isOpen,
  editingEntry,
  onClose,
  onSubmit,
  onRequestDelete,
}: CustomizationModalProps) {
  useEscClose(isOpen, onClose);

  const [name, setName] = useState(editingEntry?.name ?? '');
  const [category, setCategory] = useState(editingEntry?.category ?? 'P778-779 カスタマイズ一覧');
  const [description, setDescription] = useState(editingEntry?.description ?? '');
  const [scope, setScope] = useState<CustomizationScope>(editingEntry?.scope ?? 'cid');
  const [availableOptions, setAvailableOptions] = useState(
    editingEntry?.availableOptions ?? 'ON / OFF',
  );
  const [defaultValue, setDefaultValue] = useState(editingEntry?.defaultValue ?? 'ON');
  const [currentValue, setCurrentValue] = useState(editingEntry?.currentValue ?? 'ON');
  const [notes, setNotes] = useState(editingEntry?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        entryId: editingEntry?.id,
        category: category.trim() || 'カスタマイズ一覧',
        name: name.trim(),
        description: description.trim() || undefined,
        availableOptions: availableOptions.trim(),
        defaultValue: defaultValue.trim(),
        currentValue: currentValue.trim(),
        scope,
        notes: notes.trim() || undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingEntry ? '車両カスタマイズを編集' : '車両カスタマイズを追加'}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">項目名 *</label>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">カテゴリ</label>
              <input
                type="text"
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
            <div className="form-field full">
              <label className="form-label">機能の内容</label>
              <input
                type="text"
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">変更場所</label>
              <select
                className="select"
                value={scope}
                onChange={(e) => setScope(e.target.value as CustomizationScope)}
              >
                <option value="cid">CID（自分で変更可）</option>
                <option value="dealer">SUBARU 販売店のみ</option>
                <option value="both">CID / 販売店</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">選択肢</label>
              <input
                type="text"
                className="input"
                value={availableOptions}
                onChange={(e) => setAvailableOptions(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">初期設定</label>
              <input
                type="text"
                className="input"
                value={defaultValue}
                onChange={(e) => setDefaultValue(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">現在の設定状態</label>
              <input
                type="text"
                className="input"
                value={currentValue}
                onChange={(e) => setCurrentValue(e.target.value)}
              />
            </div>
            <div className="form-field full">
              <label className="form-label">メモ</label>
              <textarea
                className="textarea"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
            <div>
              {editingEntry && onRequestDelete && (
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => onRequestDelete(editingEntry)}
                >
                  <Trash2 size={15} />
                  この項目を削除
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                キャンセル
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? '保存中...' : '保存する'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
