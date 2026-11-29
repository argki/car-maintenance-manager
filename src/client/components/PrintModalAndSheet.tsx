import { Printer, X } from 'lucide-react';
import {
  EQUIPMENT_CATEGORY_LABELS,
  MAINTENANCE_CATEGORY_LABELS,
  SYSTEM_VERSION_CATEGORY_LABELS,
} from '../../shared/presets.js';
import { computeItemStatus, getTodayIsoDate } from '../../shared/status.js';
import { formatDateWithWareki } from '../../shared/wareki.js';
import type {
  AppSettings,
  ComputedItemStatus,
  InstalledEquipment,
  MaintenanceItem,
  MaintenanceRecord,
  SystemVersionEntry,
  VehicleProfile,
} from '../../shared/types.js';

export interface PrintSelection {
  orientation: 'portrait' | 'landscape';
  includeVehicleProfile: boolean;
  includeHistory: boolean;
  selectedItemIds: string[];
  selectedEquipmentIds: string[];
  selectedSystemVersionIds: string[];
}

interface PrintModalProps {
  isOpen: boolean;
  vehicle: VehicleProfile | null;
  items: MaintenanceItem[];
  filteredItemIds: string[];
  equipments: InstalledEquipment[];
  systemVersions: SystemVersionEntry[];
  selection: PrintSelection;
  onChangeSelection: (next: PrintSelection) => void;
  onClose: () => void;
}

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

function getStatusLabelText(c: ComputedItemStatus): string {
  if (c.status === 'archived') return 'アーカイブ';
  if (c.status === 'unscheduled') {
    return c.upcomingRecord ? '予定登録済' : '周期未設定';
  }
  if (c.status === 'overdue') {
    const dayText =
      c.daysRemaining != null && c.daysRemaining < 0 ? `${Math.abs(c.daysRemaining)}日超過` : null;
    const kmText =
      c.kmRemaining != null && c.kmRemaining < 0
        ? `${Math.abs(c.kmRemaining).toLocaleString()}km超過`
        : null;
    const detail = [dayText, kmText].filter(Boolean).join(' / ');
    return detail ? `期限超過 ${detail}` : '期限超過';
  }
  if (c.status === 'due_soon') {
    const dayText = c.daysRemaining != null ? `あと${c.daysRemaining}日` : null;
    const kmText = c.kmRemaining != null ? `あと${c.kmRemaining.toLocaleString()}km` : null;
    const detail = [dayText, kmText].filter(Boolean).join(' / ');
    return detail ? `まもなく ${detail}` : 'まもなく';
  }
  return c.daysRemaining != null ? `あと${c.daysRemaining}日` : '正常';
}

export function PrintModal({
  isOpen,
  vehicle,
  items,
  filteredItemIds,
  equipments,
  systemVersions,
  selection,
  onChangeSelection,
  onClose,
}: PrintModalProps) {
  if (!isOpen || !vehicle) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>A4 印刷設定（出力項目を選択）</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>用紙向き・レイアウト:</span>
            <button
              type="button"
              className={`btn btn-sm ${selection.orientation === 'portrait' ? 'btn-primary' : ''}`}
              onClick={() => onChangeSelection({ ...selection, orientation: 'portrait' })}
            >
              A4 縦（コンパクトカード表示）
            </button>
            <button
              type="button"
              className={`btn btn-sm ${selection.orientation === 'landscape' ? 'btn-primary' : ''}`}
              onClick={() => onChangeSelection({ ...selection, orientation: 'landscape' })}
            >
              A4 横（一覧テーブル表示）
            </button>
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={selection.includeVehicleProfile}
                onChange={(e) =>
                  onChangeSelection({ ...selection, includeVehicleProfile: e.target.checked })
                }
              />
              車両プロフィールを含める
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={selection.includeHistory}
                onChange={(e) =>
                  onChangeSelection({ ...selection, includeHistory: e.target.checked })
                }
              />
              選択した整備項目の過去履歴タイムラインを含める
            </label>
          </div>

          {/* 整備項目選択 */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 6,
              }}
            >
              <strong>
                整備項目 ({selection.selectedItemIds.length} / {items.length})
              </strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onChangeSelection({ ...selection, selectedItemIds: items.map((i) => i.id) })
                  }
                >
                  全選択
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onChangeSelection({ ...selection, selectedItemIds: filteredItemIds })
                  }
                >
                  現在表示中のみ選択
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChangeSelection({ ...selection, selectedItemIds: [] })}
                >
                  全解除
                </button>
              </div>
            </div>
            <div
              style={{
                maxHeight: 170,
                overflowY: 'auto',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: 8,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: 6,
              }}
            >
              {items.map((it) => (
                <label
                  key={it.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
                >
                  <input
                    type="checkbox"
                    checked={selection.selectedItemIds.includes(it.id)}
                    onChange={() =>
                      onChangeSelection({
                        ...selection,
                        selectedItemIds: toggleId(selection.selectedItemIds, it.id),
                      })
                    }
                  />
                  <span>{it.name}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 設置電装品選択 */}
          {equipments.length > 0 && (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <strong>
                  設置電装品 ({selection.selectedEquipmentIds.length} / {equipments.length})
                </strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onChangeSelection({
                        ...selection,
                        selectedEquipmentIds: equipments.map((eq) => eq.id),
                      })
                    }
                  >
                    全選択
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onChangeSelection({ ...selection, selectedEquipmentIds: [] })}
                  >
                    全解除
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {equipments.map((eq) => (
                  <label
                    key={eq.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.82rem',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selection.selectedEquipmentIds.includes(eq.id)}
                      onChange={() =>
                        onChangeSelection({
                          ...selection,
                          selectedEquipmentIds: toggleId(selection.selectedEquipmentIds, eq.id),
                        })
                      }
                    />
                    {eq.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* 車載バージョン選択 */}
          {systemVersions.length > 0 && (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <strong>
                  ソフトウェアバージョン ({selection.selectedSystemVersionIds.length} /{' '}
                  {systemVersions.length})
                </strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onChangeSelection({
                        ...selection,
                        selectedSystemVersionIds: systemVersions.map((sv) => sv.id),
                      })
                    }
                  >
                    全選択
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onChangeSelection({ ...selection, selectedSystemVersionIds: [] })
                    }
                  >
                    全解除
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {systemVersions.map((sv) => (
                  <label
                    key={sv.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.82rem',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selection.selectedSystemVersionIds.includes(sv.id)}
                      onChange={() =>
                        onChangeSelection({
                          ...selection,
                          selectedSystemVersionIds: toggleId(
                            selection.selectedSystemVersionIds,
                            sv.id,
                          ),
                        })
                      }
                    />
                    {sv.category === 'custom'
                      ? sv.name || SYSTEM_VERSION_CATEGORY_LABELS.custom
                      : SYSTEM_VERSION_CATEGORY_LABELS[sv.category]}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            閉じる
          </button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={15} />
            A4 印刷を実行 / PDF 保存
          </button>
        </div>
      </div>
    </div>
  );
}

interface PrintSheetProps {
  vehicle: VehicleProfile | null;
  items: MaintenanceItem[];
  records: MaintenanceRecord[];
  equipments: InstalledEquipment[];
  systemVersions: SystemVersionEntry[];
  settings: AppSettings;
  selection: PrintSelection;
}

export function PrintSheet({
  vehicle,
  items,
  records,
  equipments,
  systemVersions,
  settings,
  selection,
}: PrintSheetProps) {
  if (!vehicle) return null;

  const selectedItems = items.filter((i) => selection.selectedItemIds.includes(i.id));
  const selectedEquipments = equipments.filter((eq) =>
    selection.selectedEquipmentIds.includes(eq.id),
  );
  const selectedVersions = systemVersions.filter((sv) =>
    selection.selectedSystemVersionIds.includes(sv.id),
  );

  return (
    <div className="print-sheet">
      <style>{`@media print { @page { size: A4 ${selection.orientation}; margin: 10mm; } }`}</style>
      <div className="print-title">
        <span>愛車整備管理シート — {vehicle.name}</span>
        <span className="print-date">印刷日: {formatDateWithWareki(getTodayIsoDate())}</span>
      </div>

      {selection.includeVehicleProfile && (
        <section className="print-section">
          <div className="print-subtitle">車両プロフィール</div>
          <table className="print-table">
            <tbody>
              <tr>
                <th>型式</th>
                <td>{vehicle.modelCode || '—'}</td>
                <th>型式指定 / 類別区分</th>
                <td>
                  {vehicle.typeDesignationNumber} / {vehicle.classificationNumber}
                </td>
              </tr>
              <tr>
                <th>車台番号</th>
                <td>{vehicle.chassisNumber}</td>
                <th>初度登録年月日</th>
                <td>
                  {formatDateWithWareki(
                    vehicle.firstRegistrationDate || vehicle.firstRegistrationYearMonth,
                  )}
                </td>
              </tr>
              <tr>
                <th>ナンバー</th>
                <td>{vehicle.plateNumber || '—'}</td>
                <th>車検満了日</th>
                <td>{formatDateWithWareki(vehicle.inspectionDueDate)}</td>
              </tr>
              <tr>
                <th>総走行距離 (ODO)</th>
                <td colSpan={3}>
                  {vehicle.currentOdometerKm != null
                    ? `${vehicle.currentOdometerKm.toLocaleString()} km`
                    : '—'}
                  {vehicle.odometerUpdatedAt
                    ? `（${formatDateWithWareki(vehicle.odometerUpdatedAt)} 現在）`
                    : ''}
                </td>
              </tr>
              {Array.from(
                { length: Math.ceil((vehicle.customFields?.length ?? 0) / 2) },
                (_, rowIdx) => {
                  const left = vehicle.customFields?.[rowIdx * 2];
                  const right = vehicle.customFields?.[rowIdx * 2 + 1];
                  if (!left) return null;
                  return (
                    <tr key={left.id}>
                      <th>{left.label || '—'}</th>
                      <td colSpan={right ? 1 : 3}>{left.value || '—'}</td>
                      {right && (
                        <>
                          <th>{right.label || '—'}</th>
                          <td>{right.value || '—'}</td>
                        </>
                      )}
                    </tr>
                  );
                },
              )}
            </tbody>
          </table>
        </section>
      )}

      {selectedItems.length > 0 && (
        <section className="print-section">
          <div className="print-subtitle">整備項目一覧 ({selectedItems.length}件)</div>

          {selection.orientation === 'portrait' ? (
            <div className="card-list-narrow">
              {selectedItems.map((it) => {
                const c = computeItemStatus(
                  it,
                  records,
                  vehicle.currentOdometerKm,
                  settings,
                  undefined,
                  vehicle.firstRegistrationDate,
                );
                const nextPart = it.plannedPart || c.upcomingRecord?.partUsed;
                const isSame = Boolean(it.installedPart) && nextPart === it.installedPart;
                const statusLabel = getStatusLabelText(c);
                return (
                  <article key={it.id} className={`narrow-card ${c.status}`}>
                    <div className="narrow-card-head">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '9.5pt' }}>{it.name}</div>
                        <div style={{ fontSize: '7.8pt', color: '#64748b' }}>
                          {MAINTENANCE_CATEGORY_LABELS[it.category]}
                        </div>
                      </div>
                      <span className={`status-badge ${c.status}`}>{statusLabel}</span>
                    </div>
                    <div className="narrow-card-grid" style={{ fontSize: '8.2pt' }}>
                      <div className="narrow-card-pair">
                        <div className="narrow-card-kv">
                          <span className="narrow-card-label">最終実施</span>
                          <span className="narrow-card-val">
                            {c.latestRecord ? (
                              <>
                                {formatDateWithWareki(c.latestRecord.performedAt)}{' '}
                                <span className={`performer-badge ${c.latestRecord.performer}`}>
                                  {c.latestRecord.performer === 'self' ? 'セルフ' : '店舗'}
                                </span>
                                {c.latestRecord.shopName ? ` ${c.latestRecord.shopName}` : ''}
                              </>
                            ) : it.useFirstRegistrationAsBaseline !== false &&
                              vehicle.firstRegistrationDate ? (
                              `${formatDateWithWareki(vehicle.firstRegistrationDate)} (初度登録)`
                            ) : (
                              '未実施'
                            )}
                          </span>
                        </div>
                        <div className="narrow-card-kv">
                          <span className="narrow-card-label">推奨目安</span>
                          <span className="narrow-card-val">
                            {(() => {
                              const hasIntervalDate =
                                Boolean(it.manualNextDueDate) ||
                                (it.intervalMonths != null &&
                                  it.intervalMonths > 0 &&
                                  Boolean(c.latestRecord || vehicle.firstRegistrationDate));
                              const recDate = hasIntervalDate ? c.nextDueDate : null;
                              if (!recDate && c.nextDueKm == null) return '—';
                              return `${recDate ? formatDateWithWareki(recDate) : '—'}${c.nextDueKm != null ? ` / ${c.nextDueKm.toLocaleString()}km` : ''}`;
                            })()}
                          </span>
                        </div>
                        <div className="narrow-card-kv">
                          <span className="narrow-card-label">実施予定</span>
                          <span
                            className="narrow-card-val"
                            style={
                              c.upcomingRecord ? { color: '#1d4ed8', fontWeight: 600 } : undefined
                            }
                          >
                            {c.upcomingRecord ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span>{formatDateWithWareki(c.upcomingRecord.performedAt)}</span>
                                <span className={`performer-badge ${c.upcomingRecord.performer}`}>
                                  {c.upcomingRecord.performer === 'self' ? 'セルフ' : '店舗'}
                                </span>
                                {c.upcomingRecord.shopName && (
                                  <span>（{c.upcomingRecord.shopName}）</span>
                                )}
                              </span>
                            ) : (
                              '未定'
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="narrow-card-kv">
                        <span className="narrow-card-label">純正規格</span>
                        <span className="narrow-card-val">{it.oemSpec || '—'}</span>
                      </div>
                      <div className="narrow-card-kv">
                        <span className="narrow-card-label">現在の製品・型番</span>
                        <span className="narrow-card-val">
                          {it.installedPart || '未登録'}
                          {nextPart && (
                            <span style={{ color: '#1d4ed8', marginLeft: 8 }}>
                              （予定: {isSame ? '現在と同じ' : nextPart}）
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="maint-table">
                <thead>
                  <tr>
                    <th>ステータス</th>
                    <th>整備項目</th>
                    <th>最終実施</th>
                    <th>純正規格 (OEM)</th>
                    <th>現在の製品・型番</th>
                    <th>推奨目安 / 実施予定</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedItems.map((it) => {
                    const c = computeItemStatus(
                      it,
                      records,
                      vehicle.currentOdometerKm,
                      settings,
                      undefined,
                      vehicle.firstRegistrationDate,
                    );
                    const nextPart = it.plannedPart || c.upcomingRecord?.partUsed;
                    const isSame = Boolean(it.installedPart) && nextPart === it.installedPart;
                    const statusLabel = getStatusLabelText(c);
                    return (
                      <tr key={it.id} className={`maint-row ${c.status}`}>
                        <td>
                          <span className={`status-badge ${c.status}`}>{statusLabel}</span>
                          {c.upcomingRecord && (
                            <div style={{ fontSize: '7.5pt', color: '#1d4ed8', marginTop: 2 }}>
                              予定: {formatDateWithWareki(c.upcomingRecord.performedAt)}
                            </div>
                          )}
                        </td>
                        <td>
                          <strong>{it.name}</strong>
                          <div style={{ fontSize: '7.5pt', color: '#64748b' }}>
                            {MAINTENANCE_CATEGORY_LABELS[it.category]}
                          </div>
                        </td>
                        <td>
                          {c.latestRecord ? (
                            <div>
                              <div>{formatDateWithWareki(c.latestRecord.performedAt)}</div>
                              <div
                                style={{
                                  display: 'flex',
                                  gap: 4,
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                  marginTop: 2,
                                }}
                              >
                                <span className={`performer-badge ${c.latestRecord.performer}`}>
                                  {c.latestRecord.performer === 'self' ? 'セルフ' : '店舗'}
                                </span>
                                {c.latestRecord.shopName && (
                                  <span style={{ fontSize: '7.5pt', color: '#475569' }}>
                                    {c.latestRecord.shopName}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : it.useFirstRegistrationAsBaseline !== false &&
                            vehicle.firstRegistrationDate ? (
                            `${formatDateWithWareki(vehicle.firstRegistrationDate)} (初度登録)`
                          ) : (
                            '未実施'
                          )}
                        </td>
                        <td>{it.oemSpec || '—'}</td>
                        <td>
                          {it.installedPart || '—'}
                          {nextPart && (
                            <div style={{ fontSize: '7.5pt', color: '#1d4ed8' }}>
                              予定: {isSame ? '現在と同じ' : nextPart}
                            </div>
                          )}
                        </td>
                        <td>
                          <div>
                            <span style={{ fontSize: '7.2pt', color: '#64748b' }}>推奨目安: </span>
                            {(() => {
                              const hasIntervalDate =
                                Boolean(it.manualNextDueDate) ||
                                (it.intervalMonths != null &&
                                  it.intervalMonths > 0 &&
                                  Boolean(c.latestRecord || vehicle.firstRegistrationDate));
                              const recDate = hasIntervalDate ? c.nextDueDate : null;
                              if (!recDate && c.nextDueKm == null) return '—';
                              return `${recDate ? formatDateWithWareki(recDate) : '—'}${c.nextDueKm != null ? ` / ${c.nextDueKm.toLocaleString()}km` : ''}`;
                            })()}
                          </div>
                          <div style={{ marginTop: 2 }}>
                            <span style={{ fontSize: '7.2pt', color: '#64748b' }}>実施予定: </span>
                            <span
                              style={
                                c.upcomingRecord ? { color: '#1d4ed8', fontWeight: 600 } : undefined
                              }
                            >
                              {c.upcomingRecord ? (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <span>{formatDateWithWareki(c.upcomingRecord.performedAt)}</span>
                                  <span className={`performer-badge ${c.upcomingRecord.performer}`}>
                                    {c.upcomingRecord.performer === 'self' ? 'セルフ' : '店舗'}
                                  </span>
                                  {c.upcomingRecord.shopName && (
                                    <span>（{c.upcomingRecord.shopName}）</span>
                                  )}
                                </span>
                              ) : (
                                '未定'
                              )}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {selection.includeHistory && selectedItems.length > 0 && (
        <section className="print-section">
          <div className="print-subtitle">整備履歴タイムライン</div>
          <table className="print-table">
            <thead>
              <tr>
                <th>実施日</th>
                <th>項目名</th>
                <th>区分 / 店舗</th>
                <th>作業 / 使用型番</th>
                <th>ODO / 費用</th>
              </tr>
            </thead>
            <tbody>
              {records
                .filter((r) => selection.selectedItemIds.includes(r.itemId))
                .sort((a, b) => b.performedAt.localeCompare(a.performedAt))
                .map((r) => {
                  const item = items.find((i) => i.id === r.itemId);
                  return (
                    <tr key={r.id}>
                      <td>{formatDateWithWareki(r.performedAt)}</td>
                      <td>{item?.name ?? '—'}</td>
                      <td>
                        {r.performer === 'self' ? 'セルフ' : '店舗'}
                        {r.shopName ? ` (${r.shopName})` : ''}
                      </td>
                      <td>
                        {r.actionType}
                        {r.partUsed ? ` / ${r.partUsed}` : ''}
                      </td>
                      <td>
                        {r.odometerKm != null ? `${r.odometerKm.toLocaleString()}km` : '—'} /{' '}
                        {r.costYen != null ? `¥${r.costYen.toLocaleString()}` : '—'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </section>
      )}

      {selectedEquipments.length > 0 && (
        <section className="print-section">
          <div className="print-subtitle">設置電装品台帳</div>
          <table className="print-table">
            <thead>
              <tr>
                <th>カテゴリ</th>
                <th>製品名 / 型番</th>
                <th>詳細情報（SD・ETC管理番号等）</th>
              </tr>
            </thead>
            <tbody>
              {selectedEquipments.map((eq) => (
                <tr key={eq.id}>
                  <td>{EQUIPMENT_CATEGORY_LABELS[eq.category]}</td>
                  <td>
                    {eq.name}
                    {eq.modelNumber ? ` (${eq.modelNumber})` : ''}
                  </td>
                  <td>
                    {[
                      eq.powerSource && `電源: ${eq.powerSource}`,
                      eq.sdCardModel && `SD: ${eq.sdCardModel}`,
                      eq.etcManagementNumber && `車載器管理番号: ${eq.etcManagementNumber}`,
                      eq.etcModelApprovalNumber && `型式登録: ${eq.etcModelApprovalNumber}`,
                    ]
                      .filter(Boolean)
                      .join(' / ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {selectedVersions.length > 0 && (
        <section className="print-section print-page-break-before">
          <div className="print-subtitle">ソフトウェアバージョン</div>
          <table className="print-table">
            <thead>
              <tr>
                <th>項目名</th>
                <th>現在バージョン</th>
                <th>更新日 / 方法</th>
              </tr>
            </thead>
            <tbody>
              {selectedVersions.map((sv) => {
                const label =
                  sv.category === 'custom'
                    ? sv.name || SYSTEM_VERSION_CATEGORY_LABELS.custom
                    : SYSTEM_VERSION_CATEGORY_LABELS[sv.category];
                const methodLabel = sv.performer
                  ? sv.performer === 'self'
                    ? 'セルフ'
                    : sv.shopName
                      ? `店舗 (${sv.shopName})`
                      : '店舗'
                  : sv.updateMethod || '';
                return (
                  <tr key={sv.id}>
                    <td>{label}</td>
                    <td>{sv.currentVersion || '—'}</td>
                    <td>
                      {sv.updatedDate ? formatDateWithWareki(sv.updatedDate) : '—'}
                      {methodLabel ? ` / ${methodLabel}` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
