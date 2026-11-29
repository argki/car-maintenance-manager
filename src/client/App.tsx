import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Car, Plus } from 'lucide-react';
import { api, CLIENT_ID, IS_STATIC_MODE, LOCAL_STORAGE_STORE_KEY } from './api.js';
import { HeaderBar, type SaveStatus } from './components/HeaderBar.js';
import { MaintenanceList, type ListFilterState } from './components/MaintenanceList.js';
import { ManagementPanel } from './components/ManagementPanel.js';
import { ConfirmDeleteModal, HistoryModal, ItemModal, RecordModal } from './components/Modals.js';
import { PrintModal, PrintSheet, type PrintSelection } from './components/PrintModalAndSheet.js';
import { SummarySection } from './components/SummarySection.js';
import { computeItemStatus, sortMaintenanceItems } from '../shared/status.js';
import type {
  MaintenanceItem,
  MaintenanceRecord,
  MaintenanceStore,
  SystemVersionEntry,
  VehicleCustomizationSetting,
  VehicleProfile,
} from '../shared/types.js';

const SESSION_KEY = 'car_maint_ui_state_v1';

const DEFAULT_FILTERS: ListFilterState = {
  search: '',
  category: 'all',
  status: 'all',
  performer: 'all',
  showArchived: false,
  sortMode: 'due_asc',
  viewMode: 'flat',
};

interface SessionUiState {
  selectedVehicleId: string | null;
  summaryOpen: boolean;
  managementOpen: boolean;
  filters: ListFilterState;
  printSelection: PrintSelection;
}

function loadSessionUiState(): SessionUiState {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionUiState>;
      return {
        selectedVehicleId: parsed.selectedVehicleId ?? null,
        summaryOpen: Boolean(parsed.summaryOpen),
        managementOpen: Boolean(parsed.managementOpen),
        filters: { ...DEFAULT_FILTERS, ...(parsed.filters ?? {}) },
        printSelection: {
          orientation: parsed.printSelection?.orientation ?? 'portrait',
          includeVehicleProfile: parsed.printSelection?.includeVehicleProfile ?? true,
          includeHistory: parsed.printSelection?.includeHistory ?? false,
          selectedItemIds: parsed.printSelection?.selectedItemIds ?? [],
          selectedEquipmentIds: parsed.printSelection?.selectedEquipmentIds ?? [],
          selectedSystemVersionIds: parsed.printSelection?.selectedSystemVersionIds ?? [],
        },
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    selectedVehicleId: null,
    summaryOpen: false,
    managementOpen: false,
    filters: DEFAULT_FILTERS,
    printSelection: {
      orientation: 'portrait',
      includeVehicleProfile: true,
      includeHistory: false,
      selectedItemIds: [],
      selectedEquipmentIds: [],
      selectedSystemVersionIds: [],
    },
  };
}

export function App() {
  const [store, setStore] = useState<MaintenanceStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');

  // タブ独立の UI 状態
  const [uiState, setUiState] = useState<SessionUiState>(() => loadSessionUiState());

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(uiState));
    } catch {
      // ignore
    }
  }, [uiState]);

  // Undo / Redo スタック
  const [undoStack, setUndoStack] = useState<MaintenanceStore[]>([]);
  const [redoStack, setRedoStack] = useState<MaintenanceStore[]>([]);

  // モーダル状態
  const [recordModal, setRecordModal] = useState<{
    isOpen: boolean;
    itemId?: string;
    editing?: MaintenanceRecord | null;
  }>({ isOpen: false });
  const [itemModal, setItemModal] = useState<{
    isOpen: boolean;
    editing?: MaintenanceItem | null;
    initialDraft?: Partial<MaintenanceItem> | null;
  }>({ isOpen: false });
  const [historyItem, setHistoryItem] = useState<MaintenanceItem | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // SSE 同期 & 編集中保護
  const [pendingRemoteUpdate, setPendingRemoteUpdate] = useState(false);
  const isEditingModalOpen =
    recordModal.isOpen || itemModal.isOpen || Boolean(confirmDelete?.isOpen);
  const isEditingRef = useRef(isEditingModalOpen);
  useEffect(() => {
    isEditingRef.current = isEditingModalOpen;
  }, [isEditingModalOpen]);

  const fetchStore = useCallback(async () => {
    try {
      const data = await api.getStore();
      setStore(data);
      setErrorMsg(null);
      setPendingRemoteUpdate(false);
      setUiState((prev) => {
        const stillExists =
          prev.selectedVehicleId && data.vehicles.some((v) => v.id === prev.selectedVehicleId);
        const nextVehicleId = stillExists ? prev.selectedVehicleId : (data.vehicles[0]?.id ?? null);
        return nextVehicleId === prev.selectedVehicleId
          ? prev
          : { ...prev, selectedVehicleId: nextVehicleId };
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'データの読み込みに失敗しました。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchStore();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchStore]);

  // モーダルを閉じたときに保留中の他タブ更新があれば反映
  useEffect(() => {
    if (!isEditingModalOpen && pendingRemoteUpdate) {
      const timer = window.setTimeout(() => {
        void fetchStore();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isEditingModalOpen, pendingRemoteUpdate, fetchStore]);

  // SSE リアルタイム同期（静的モード時は storage イベントで他タブ同期）
  useEffect(() => {
    if (IS_STATIC_MODE) {
      const onStorage = (ev: StorageEvent) => {
        if (ev.key !== LOCAL_STORAGE_STORE_KEY) return;
        if (isEditingRef.current) {
          setPendingRemoteUpdate(true);
        } else {
          void fetchStore();
        }
      };
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('storage', onStorage);
      };
    }

    let hasConnectedOnce = false;
    const es = new EventSource('/api/events');

    es.onopen = () => {
      if (hasConnectedOnce) {
        if (isEditingRef.current) setPendingRemoteUpdate(true);
        else void fetchStore();
      }
      hasConnectedOnce = true;
    };

    es.addEventListener('store-updated', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent<string>).data) as {
          clientId?: string | null;
        };
        if (payload.clientId === CLIENT_ID) return;
        if (isEditingRef.current) {
          setPendingRemoteUpdate(true);
        } else {
          void fetchStore();
        }
      } catch {
        // ignore malformed sse event
      }
    });

    return () => {
      es.close();
    };
  }, [fetchStore]);

  const runMutation = useCallback(
    async (action: () => Promise<unknown>, recordUndo = true) => {
      if (recordUndo && store) {
        const snapshot = JSON.parse(JSON.stringify(store)) as MaintenanceStore;
        setUndoStack((prev) => [...prev.slice(-19), snapshot]);
        setRedoStack([]);
      }
      setSaveStatus('saving');
      try {
        await action();
        await fetchStore();
        setSaveStatus('saved');
      } catch (err) {
        setSaveStatus('error');
        setErrorMsg(err instanceof Error ? err.message : '保存に失敗しました。');
        throw err;
      }
    },
    [store, fetchStore],
  );

  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0 || !store) return;
    const prevSnapshot = undoStack[undoStack.length - 1]!;
    const currentSnapshot = JSON.parse(JSON.stringify(store)) as MaintenanceStore;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, currentSnapshot]);
    setSaveStatus('saving');
    try {
      await api.replaceStore(prevSnapshot);
      await fetchStore();
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
    }
  }, [undoStack, store, fetchStore]);

  const handleRedo = useCallback(async () => {
    if (redoStack.length === 0 || !store) return;
    const nextSnapshot = redoStack[redoStack.length - 1]!;
    const currentSnapshot = JSON.parse(JSON.stringify(store)) as MaintenanceStore;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, currentSnapshot]);
    setSaveStatus('saving');
    try {
      await api.replaceStore(nextSnapshot);
      await fetchStore();
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
    }
  }, [redoStack, store, fetchStore]);

  // Ctrl+Z / Ctrl+Y (Cmd+Z / Cmd+Shift+Z) ショートカット（IME変換中・入力欄フォーカス時は保護）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        void handleUndo();
      } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
        e.preventDefault();
        void handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const selectedVehicle = useMemo(
    () => store?.vehicles.find((v) => v.id === uiState.selectedVehicleId) ?? null,
    [store, uiState.selectedVehicleId],
  );

  const vehicleItems = useMemo(
    () =>
      store && selectedVehicle ? store.items.filter((i) => i.vehicleId === selectedVehicle.id) : [],
    [store, selectedVehicle],
  );

  const vehicleRecords = useMemo(
    () =>
      store && selectedVehicle
        ? store.records.filter((r) => r.vehicleId === selectedVehicle.id)
        : [],
    [store, selectedVehicle],
  );

  const vehicleEquipments = useMemo(
    () =>
      store && selectedVehicle
        ? store.equipments.filter((e) => e.vehicleId === selectedVehicle.id)
        : [],
    [store, selectedVehicle],
  );

  const vehicleSystemVersions = useMemo(
    () =>
      store && selectedVehicle
        ? store.systemVersions.filter((s) => s.vehicleId === selectedVehicle.id)
        : [],
    [store, selectedVehicle],
  );

  const vehicleCustomizations = useMemo(
    () =>
      store && selectedVehicle
        ? (store.customizations ?? []).filter((c) => c.vehicleId === selectedVehicle.id)
        : [],
    [store, selectedVehicle],
  );

  const shopSuggestions = useMemo(() => {
    if (!store) return [];
    const set = new Set<string>();
    for (const r of store.records) {
      if (r.shopName?.trim()) set.add(r.shopName.trim());
    }
    for (const eq of store.equipments) {
      if (eq.shopName?.trim()) set.add(eq.shopName.trim());
      if (eq.etcSetupShopName?.trim()) set.add(eq.etcSetupShopName.trim());
    }
    for (const sv of store.systemVersions) {
      if (sv.shopName?.trim()) set.add(sv.shopName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [store]);

  const partSuggestionsByItem = useMemo(() => {
    if (!store) return {} as Record<string, string[]>;
    const map: Record<string, string[]> = {};
    for (const item of store.items) {
      const set = new Set<string>();
      for (const other of store.items) {
        if (other.id === item.id || other.name === item.name) {
          if (other.installedPart?.trim()) set.add(other.installedPart.trim());
          if (other.plannedPart?.trim()) set.add(other.plannedPart.trim());
          for (const rec of store.records) {
            if (rec.itemId === other.id && rec.partUsed?.trim()) {
              set.add(rec.partUsed.trim());
            }
          }
        }
      }
      map[item.id] = Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
    }
    return map;
  }, [store]);

  const actionSuggestions = useMemo(() => {
    const defaults = [
      '交換',
      '補充',
      '点検',
      '施工',
      'ローテーション',
      '装着（使用開始）',
      '取り外し（保管）',
      '空気圧調整',
      'フォーマット',
      '地図データ更新',
      '設定変更',
    ];
    const set = new Set<string>(defaults);
    if (store) {
      for (const r of store.records) {
        if (r.actionType?.trim()) set.add(r.actionType.trim());
      }
    }
    return Array.from(set);
  }, [store]);

  const sortedVehicleItems = useMemo(() => {
    if (!store || !selectedVehicle) return vehicleItems;
    return sortMaintenanceItems(
      vehicleItems,
      vehicleRecords,
      selectedVehicle.currentOdometerKm,
      store.settings,
      uiState.filters.sortMode,
      undefined,
      selectedVehicle.firstRegistrationDate,
    );
  }, [store, selectedVehicle, vehicleItems, vehicleRecords, uiState.filters.sortMode]);

  // 印刷対象「現在表示中のみ選択」用のフィルタ済み ID 一覧
  const filteredItemIds = useMemo(() => {
    if (!store || !selectedVehicle) return [];
    const q = uiState.filters.search.trim().toLowerCase();
    return sortedVehicleItems
      .filter((item) => {
        const computed = computeItemStatus(
          item,
          vehicleRecords,
          selectedVehicle.currentOdometerKm,
          store.settings,
          undefined,
          selectedVehicle.firstRegistrationDate,
        );
        if (!uiState.filters.showArchived && computed.status === 'archived') return false;
        if (uiState.filters.category !== 'all' && item.category !== uiState.filters.category) {
          return false;
        }
        if (
          uiState.filters.status === 'action_needed' &&
          computed.status !== 'overdue' &&
          computed.status !== 'due_soon'
        ) {
          return false;
        }
        if (uiState.filters.status === 'ok' && computed.status !== 'ok') return false;
        if (q && !item.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .map((i) => i.id);
  }, [store, selectedVehicle, sortedVehicleItems, vehicleRecords, uiState.filters]);

  const openPrintModal = () => {
    setUiState((prev) => {
      const hasAnySelected =
        prev.printSelection.selectedItemIds.length > 0 ||
        prev.printSelection.selectedEquipmentIds.length > 0 ||
        prev.printSelection.selectedSystemVersionIds.length > 0;
      if (hasAnySelected) return prev;
      return {
        ...prev,
        printSelection: {
          ...prev.printSelection,
          selectedItemIds: filteredItemIds,
          selectedEquipmentIds: vehicleEquipments.map((e) => e.id),
          selectedSystemVersionIds: vehicleSystemVersions.map((s) => s.id),
        },
      };
    });
    setPrintOpen(true);
  };

  if (loading && !store) {
    return (
      <div className="app-shell">
        <p style={{ padding: 24, color: '#64748b' }}>読み込み中...</p>
      </div>
    );
  }

  return (
    <>
      <div className="app-shell">
        {store && (
          <HeaderBar
            vehicles={store.vehicles}
            selectedVehicleId={uiState.selectedVehicleId}
            onSelectVehicle={(vehicleId) =>
              setUiState((prev) => ({ ...prev, selectedVehicleId: vehicleId }))
            }
            saveStatus={saveStatus}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={() => void handleUndo()}
            onRedo={() => void handleRedo()}
            onOpenPrint={openPrintModal}
            onRefresh={() => void fetchStore()}
          />
        )}

        {pendingRemoteUpdate && (
          <div className="notice-banner no-print">
            <span>
              他のウィンドウ・タブでデータが更新されました（編集中フォーム保護のため保留中）。
            </span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void fetchStore()}
            >
              最新を反映
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            className="notice-banner no-print"
            style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#b45309' }}
          >
            <span>{errorMsg}</span>
            <button type="button" className="btn btn-sm" onClick={() => setErrorMsg(null)}>
              閉じる
            </button>
          </div>
        )}

        {store && !selectedVehicle && (
          <section
            className="main-card no-print"
            style={{ textAlign: 'center', padding: '32px 16px' }}
          >
            <Car size={36} color="#2563eb" style={{ marginBottom: 8 }} />
            <h2 style={{ margin: '0 0 8px' }}>まずは愛車を登録しましょう</h2>
            <p style={{ margin: '0 0 16px', color: '#475569', fontSize: '0.9rem' }}>
              型式指定番号・類別区分番号・車台番号などを登録すると、代表的な整備項目プリセット（オイル・タイヤ・ワイパー部位別・撥水・点検等）をワンクリックで準備できます。
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setUiState((prev) => ({ ...prev, managementOpen: true }))}
            >
              <Plus size={16} />
              車両登録フォームを開く
            </button>
          </section>
        )}

        {store && selectedVehicle && (
          <>
            <SummarySection
              isOpen={uiState.summaryOpen}
              onToggle={() => setUiState((prev) => ({ ...prev, summaryOpen: !prev.summaryOpen }))}
              items={vehicleItems}
              records={vehicleRecords}
              currentOdometerKm={selectedVehicle.currentOdometerKm}
              firstRegistrationDate={selectedVehicle.firstRegistrationDate}
              settings={store.settings}
            />

            <MaintenanceList
              items={vehicleItems}
              records={vehicleRecords}
              currentOdometerKm={selectedVehicle.currentOdometerKm}
              firstRegistrationDate={selectedVehicle.firstRegistrationDate}
              settings={store.settings}
              filters={uiState.filters}
              onChangeFilters={(filters) => setUiState((prev) => ({ ...prev, filters }))}
              onOpenAddItem={() => setItemModal({ isOpen: true, editing: null })}
              onOpenEditItem={(item) =>
                setItemModal({ isOpen: true, editing: item, initialDraft: null })
              }
              onDuplicateItem={(item) =>
                setItemModal({
                  isOpen: true,
                  editing: null,
                  initialDraft: {
                    name: `${item.name}（コピー）`,
                    category: item.category,
                    oemSpec: item.oemSpec,
                    installedPart: item.installedPart,
                    plannedPart: item.plannedPart,
                    intervalMonths: item.intervalMonths,
                    intervalKm: item.intervalKm,
                    kmTrackingMode: item.kmTrackingMode,
                    useFirstRegistrationAsBaseline: item.useFirstRegistrationAsBaseline,
                    notes: item.notes,
                  },
                })
              }
              onOpenHistory={(item) => setHistoryItem(item)}
            />
          </>
        )}

        {store && (
          <ManagementPanel
            key={selectedVehicle?.id ?? 'no-vehicle'}
            isOpen={uiState.managementOpen}
            onToggle={() =>
              setUiState((prev) => ({ ...prev, managementOpen: !prev.managementOpen }))
            }
            store={store}
            selectedVehicle={selectedVehicle}
            vehicleItems={vehicleItems}
            vehicleRecords={vehicleRecords}
            vehicleSystemVersions={vehicleSystemVersions}
            vehicleCustomizations={vehicleCustomizations}
            shopSuggestions={shopSuggestions}
            onAddVehicle={async (payload) => {
              await runMutation(async () => {
                const created = await api.addVehicle(payload);
                setUiState((prev) => ({ ...prev, selectedVehicleId: created.id }));
              });
            }}
            onUpdateVehicle={async (id, patch) => {
              await runMutation(() => api.updateVehicle(id, patch));
            }}
            onDeleteVehicle={(vehicle: VehicleProfile) => {
              const itemCount = store.items.filter((i) => i.vehicleId === vehicle.id).length;
              const recCount = store.records.filter((r) => r.vehicleId === vehicle.id).length;
              setConfirmDelete({
                isOpen: true,
                title: `車両「${vehicle.name}」を削除`,
                description: `この車両と、紐づく整備項目 ${itemCount}件・整備履歴 ${recCount}件を削除します。よろしいですか？`,
                onConfirm: async () => {
                  await runMutation(() => api.deleteVehicle(vehicle.id));
                },
              });
            }}
            onAddSystemVersion={async (payload) => {
              await runMutation(() => api.addSystemVersion(payload));
            }}
            onUpdateSystemVersion={async (id, patch) => {
              await runMutation(() => api.updateSystemVersion(id, patch));
            }}
            onDeleteSystemVersion={(sv: SystemVersionEntry) => {
              setConfirmDelete({
                isOpen: true,
                title: `バージョン項目「${sv.name}」を削除`,
                description: `ソフトウェアバージョン項目「${sv.name}」を削除します。よろしいですか？`,
                onConfirm: async () => {
                  await runMutation(() => api.deleteSystemVersion(sv.id));
                },
              });
            }}
            onAddCustomization={async (payload) => {
              await runMutation(() => api.addCustomization(payload));
            }}
            onUpdateCustomization={async (id, patch) => {
              await runMutation(() => api.updateCustomization(id, patch));
            }}
            onDeleteCustomization={(cust: VehicleCustomizationSetting) => {
              setConfirmDelete({
                isOpen: true,
                title: `カスタマイズ項目「${cust.name}」を削除`,
                description: `カスタマイズ設定「${cust.name}」を削除します。よろしいですか？`,
                onConfirm: async () => {
                  await runMutation(() => api.deleteCustomization(cust.id));
                },
              });
            }}
            onUpdateSettings={async (patch) => {
              await runMutation(() => api.updateSettings(patch));
            }}
            onImportCsv={async (payload) => {
              let out!: Awaited<ReturnType<typeof api.importCsv>>;
              await runMutation(async () => {
                out = await api.importCsv(payload);
              });
              return out;
            }}
            onImportStoreJson={async (data) => {
              await runMutation(() => api.replaceStore(data));
            }}
          />
        )}
      </div>

      {/* モーダル群 */}
      {recordModal.isOpen && selectedVehicle && (
        <RecordModal
          isOpen={recordModal.isOpen}
          items={vehicleItems}
          initialItemId={recordModal.itemId}
          editingRecord={recordModal.editing}
          shopSuggestions={shopSuggestions}
          partSuggestionsByItem={partSuggestionsByItem}
          actionSuggestions={actionSuggestions}
          onClose={() => setRecordModal({ isOpen: false })}
          onSubmit={async (payload) => {
            if (payload.recordId) {
              await runMutation(() =>
                api.updateRecord(payload.recordId!, {
                  performedAt: payload.performedAt,
                  performer: payload.performer,
                  shopName: payload.shopName,
                  actionType: payload.actionType,
                  partUsed: payload.partUsed,
                  odometerKm: payload.odometerKm,
                  partsCostYen: payload.partsCostYen,
                  laborCostYen: payload.laborCostYen,
                  costYen: payload.costYen,
                  notes: payload.notes,
                  updateInstalledPart: payload.updateInstalledPart,
                }),
              );
            } else {
              await runMutation(() =>
                api.addRecord({
                  vehicleId: selectedVehicle.id,
                  itemId: payload.itemId,
                  performedAt: payload.performedAt,
                  performer: payload.performer,
                  shopName: payload.shopName,
                  actionType: payload.actionType,
                  partUsed: payload.partUsed,
                  odometerKm: payload.odometerKm,
                  partsCostYen: payload.partsCostYen,
                  laborCostYen: payload.laborCostYen,
                  costYen: payload.costYen,
                  notes: payload.notes,
                  updateInstalledPart: payload.updateInstalledPart,
                  updateVehicleOdometer: payload.updateVehicleOdometer,
                }),
              );
            }
          }}
        />
      )}

      {itemModal.isOpen && selectedVehicle && (
        <ItemModal
          isOpen={itemModal.isOpen}
          editingItem={itemModal.editing}
          initialDraft={itemModal.initialDraft}
          partSuggestions={
            itemModal.editing ? (partSuggestionsByItem[itemModal.editing.id] ?? []) : []
          }
          onClose={() => setItemModal({ isOpen: false })}
          onSubmit={async (payload) => {
            if (payload.itemId) {
              await runMutation(() =>
                api.updateItem(payload.itemId!, {
                  name: payload.name,
                  category: payload.category,
                  oemSpec: payload.oemSpec,
                  installedPart: payload.installedPart,
                  plannedPart: payload.plannedPart,
                  intervalMonths: payload.intervalMonths,
                  intervalKm: payload.intervalKm,
                  kmTrackingMode: payload.kmTrackingMode,
                  manualNextDueDate: payload.manualNextDueDate,
                  manualNextDueKm: payload.manualNextDueKm,
                  useFirstRegistrationAsBaseline: payload.useFirstRegistrationAsBaseline,
                  archived: payload.archived,
                  notes: payload.notes,
                }),
              );
            } else {
              await runMutation(() =>
                api.addItem({
                  vehicleId: selectedVehicle.id,
                  name: payload.name,
                  category: payload.category,
                  oemSpec: payload.oemSpec,
                  installedPart: payload.installedPart,
                  plannedPart: payload.plannedPart,
                  intervalMonths: payload.intervalMonths,
                  intervalKm: payload.intervalKm,
                  kmTrackingMode: payload.kmTrackingMode,
                  manualNextDueDate: payload.manualNextDueDate,
                  manualNextDueKm: payload.manualNextDueKm,
                  useFirstRegistrationAsBaseline: payload.useFirstRegistrationAsBaseline,
                  archived: payload.archived,
                  notes: payload.notes,
                }),
              );
            }
          }}
          onRequestDelete={(item) => {
            const recCount = vehicleRecords.filter((r) => r.itemId === item.id).length;
            setItemModal({ isOpen: false });
            setConfirmDelete({
              isOpen: true,
              title: `整備項目「${item.name}」を削除`,
              description: `整備項目「${item.name}」と、紐づく整備履歴 ${recCount}件を削除します。よろしいですか？`,
              onConfirm: async () => {
                await runMutation(() => api.deleteItem(item.id));
              },
            });
          }}
        />
      )}

      <HistoryModal
        item={historyItem}
        records={vehicleRecords}
        onClose={() => setHistoryItem(null)}
        onAddRecord={(itemId) => setRecordModal({ isOpen: true, itemId, editing: null })}
        onEditRecord={(rec) => {
          setHistoryItem(null);
          setRecordModal({ isOpen: true, itemId: rec.itemId, editing: rec });
        }}
        onDeleteRecord={(rec) => {
          setConfirmDelete({
            isOpen: true,
            title: '整備履歴を削除',
            description: `${rec.performedAt} の「${rec.actionType}」記録を削除します。よろしいですか？`,
            onConfirm: async () => {
              await runMutation(() => api.deleteRecord(rec.id));
            },
          });
        }}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(confirmDelete?.isOpen)}
        title={confirmDelete?.title ?? ''}
        description={confirmDelete?.description ?? ''}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (confirmDelete) await confirmDelete.onConfirm();
        }}
      />

      <PrintModal
        isOpen={printOpen}
        vehicle={selectedVehicle}
        items={sortedVehicleItems}
        filteredItemIds={filteredItemIds}
        equipments={[]}
        systemVersions={vehicleSystemVersions}
        selection={uiState.printSelection}
        onChangeSelection={(printSelection) => setUiState((prev) => ({ ...prev, printSelection }))}
        onClose={() => setPrintOpen(false)}
      />

      {store && (
        <PrintSheet
          vehicle={selectedVehicle}
          items={sortedVehicleItems}
          records={vehicleRecords}
          equipments={[]}
          systemVersions={vehicleSystemVersions}
          settings={store.settings}
          selection={uiState.printSelection}
        />
      )}
    </>
  );
}
