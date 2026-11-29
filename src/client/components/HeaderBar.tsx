import {
  Car,
  CheckCircle2,
  Loader2,
  Printer,
  Redo2,
  RefreshCw,
  Undo2,
  AlertTriangle,
} from 'lucide-react';
import { formatDateWithWareki } from '../../shared/wareki.js';
import type { VehicleProfile } from '../../shared/types.js';

export type SaveStatus = 'saved' | 'saving' | 'error';

interface HeaderBarProps {
  vehicles: VehicleProfile[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  saveStatus: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenPrint: () => void;
  onRefresh: () => void;
}

export function HeaderBar({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
  saveStatus,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenPrint,
  onRefresh,
}: HeaderBarProps) {
  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;

  return (
    <header className="app-header no-print">
      <div className="header-vehicle-bar">
        <div className="header-brand">
          <Car size={22} color="#2563eb" />
          <h1>愛車整備状態管理</h1>
        </div>

        <select
          aria-label="車両を選択"
          className="select select-inline"
          value={selectedVehicleId ?? ''}
          onChange={(e) => onSelectVehicle(e.target.value)}
          disabled={vehicles.length === 0}
        >
          {vehicles.length === 0 ? (
            <option value="">車両未登録</option>
          ) : (
            vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
                {v.chassisNumber ? ` [${v.chassisNumber}]` : ''}
              </option>
            ))
          )}
        </select>

        {selectedVehicle && (
          <div className="vehicle-meta-pills">
            {selectedVehicle.currentOdometerKm != null && (
              <span className="meta-pill">
                ODO: {selectedVehicle.currentOdometerKm.toLocaleString()} km
                {selectedVehicle.odometerUpdatedAt
                  ? `（${formatDateWithWareki(selectedVehicle.odometerUpdatedAt)} 現在）`
                  : ''}
              </span>
            )}
            {selectedVehicle.inspectionDueDate && (
              <span className="meta-pill">
                車検満了: {formatDateWithWareki(selectedVehicle.inspectionDueDate)}
              </span>
            )}
            {selectedVehicle.plateNumber && (
              <span className="meta-pill">{selectedVehicle.plateNumber}</span>
            )}
          </div>
        )}
      </div>

      <div className="header-actions">
        <span className={`save-badge ${saveStatus}`} role="status">
          {saveStatus === 'saved' && (
            <>
              <CheckCircle2 size={14} />
              ローカル保存済み
            </>
          )}
          {saveStatus === 'saving' && (
            <>
              <Loader2 size={14} />
              保存中...
            </>
          )}
          {saveStatus === 'error' && (
            <>
              <AlertTriangle size={14} />
              保存エラー
            </>
          )}
        </span>

        <button
          type="button"
          className="btn btn-sm"
          onClick={onUndo}
          disabled={!canUndo}
          title="元に戻す (Ctrl+Z / Cmd+Z)"
        >
          <Undo2 size={15} />
          戻す
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onRedo}
          disabled={!canRedo}
          title="やり直す (Ctrl+Y / Cmd+Shift+Z)"
        >
          <Redo2 size={15} />
          やり直す
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenPrint}
          disabled={!selectedVehicle}
          title="A4 印刷設定を開く"
        >
          <Printer size={15} />
          A4 印刷
        </button>
        <button type="button" className="btn btn-sm" onClick={onRefresh} title="最新データを再読込">
          <RefreshCw size={15} />
        </button>
      </div>
    </header>
  );
}
