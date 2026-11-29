import { Fragment, useMemo } from 'react';
import { Copy, Edit3, History, Layers, List, Plus, Search } from 'lucide-react';
import { MAINTENANCE_CATEGORY_LABELS, MAINTENANCE_CATEGORY_ORDER } from '../../shared/presets.js';
import { compareComputedItems, computeItemStatus, type SortMode } from '../../shared/status.js';
import { formatDateWithWareki } from '../../shared/wareki.js';
import type {
  AppSettings,
  ComputedItemStatus,
  MaintenanceCategory,
  MaintenanceItem,
  MaintenanceRecord,
  PerformerType,
} from '../../shared/types.js';

export type { SortMode };
export type ViewMode = 'flat' | 'grouped';
export type StatusFilter = 'all' | 'action_needed' | 'ok';
export type PerformerFilter = 'all' | PerformerType;

export interface ListFilterState {
  search: string;
  category: 'all' | MaintenanceCategory;
  status: StatusFilter;
  performer: PerformerFilter;
  showArchived: boolean;
  sortMode: SortMode;
  viewMode: ViewMode;
}

interface EnrichedItem {
  item: MaintenanceItem;
  computed: ComputedItemStatus;
}

interface MaintenanceListProps {
  items: MaintenanceItem[];
  records: MaintenanceRecord[];
  currentOdometerKm?: number;
  firstRegistrationDate?: string;
  settings: AppSettings;
  filters: ListFilterState;
  onChangeFilters: (next: ListFilterState) => void;
  onOpenAddItem: () => void;
  onOpenEditItem: (item: MaintenanceItem) => void;
  onDuplicateItem: (item: MaintenanceItem) => void;
  onOpenHistory: (item: MaintenanceItem) => void;
}

function StatusBadge({ computed }: { computed: ComputedItemStatus }) {
  const { status, daysRemaining, kmRemaining, upcomingRecord } = computed;
  const upcomingBadge = upcomingRecord ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
      <span className="status-badge due_soon">
        予定あり: {formatDateWithWareki(upcomingRecord.performedAt)}
      </span>
      <span className={`performer-badge ${upcomingRecord.performer}`}>
        {upcomingRecord.performer === 'self' ? 'セルフ' : '店舗'}
      </span>
      {upcomingRecord.shopName && (
        <span style={{ fontSize: '0.74rem', color: '#475569' }}>{upcomingRecord.shopName}</span>
      )}
    </div>
  ) : null;

  if (status === 'archived') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <span className="status-badge archived">アーカイブ</span>
        {upcomingBadge}
      </div>
    );
  }
  if (status === 'unscheduled') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <span className="status-badge unscheduled">
          {upcomingRecord ? '予定登録済' : '周期未設定 / 未実施'}
        </span>
        {upcomingBadge}
      </div>
    );
  }
  if (status === 'overdue') {
    const dayText =
      daysRemaining != null && daysRemaining < 0 ? `${Math.abs(daysRemaining)}日超過` : null;
    const kmText =
      kmRemaining != null && kmRemaining < 0
        ? `${Math.abs(kmRemaining).toLocaleString()}km超過`
        : null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <span className="status-badge overdue">
          期限超過 {[dayText, kmText].filter(Boolean).join(' / ')}
        </span>
        {upcomingBadge}
      </div>
    );
  }
  if (status === 'due_soon') {
    const dayText = daysRemaining != null ? `あと${daysRemaining}日` : null;
    const kmText = kmRemaining != null ? `あと${kmRemaining.toLocaleString()}km` : null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <span className="status-badge due_soon">
          まもなく {[dayText, kmText].filter(Boolean).join(' / ')}
        </span>
        {upcomingBadge}
      </div>
    );
  }
  const okDay = daysRemaining != null ? `あと${daysRemaining}日` : '正常';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
      <span className="status-badge ok">{okDay}</span>
      {upcomingBadge}
    </div>
  );
}

export function MaintenanceList({
  items,
  records,
  currentOdometerKm,
  firstRegistrationDate,
  settings,
  filters,
  onChangeFilters,
  onOpenAddItem,
  onOpenEditItem,
  onDuplicateItem,
  onOpenHistory,
}: MaintenanceListProps) {
  const enriched = useMemo<EnrichedItem[]>(() => {
    return items.map((item) => ({
      item,
      computed: computeItemStatus(
        item,
        records,
        currentOdometerKm,
        settings,
        undefined,
        firstRegistrationDate,
      ),
    }));
  }, [items, records, currentOdometerKm, settings, firstRegistrationDate]);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = enriched.filter(({ item, computed }) => {
      if (!filters.showArchived && computed.status === 'archived') return false;
      if (filters.category !== 'all' && item.category !== filters.category) return false;
      if (
        filters.status === 'action_needed' &&
        computed.status !== 'overdue' &&
        computed.status !== 'due_soon'
      ) {
        return false;
      }
      if (filters.status === 'ok' && computed.status !== 'ok') return false;
      if (filters.performer !== 'all') {
        if (!computed.latestRecord || computed.latestRecord.performer !== filters.performer) {
          return false;
        }
      }
      if (q) {
        const haystack = [
          item.name,
          item.oemSpec,
          item.installedPart,
          item.plannedPart ?? '',
          item.notes ?? '',
          computed.latestRecord?.shopName ?? '',
          computed.latestRecord?.partUsed ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => compareComputedItems(a, b, filters.sortMode));

    return list;
  }, [enriched, filters]);

  const grouped = useMemo(() => {
    if (filters.viewMode !== 'grouped') return null;
    const groups = new Map<MaintenanceCategory, EnrichedItem[]>();
    for (const cat of MAINTENANCE_CATEGORY_ORDER) groups.set(cat, []);
    for (const entry of filtered) {
      groups.get(entry.item.category)?.push(entry);
    }
    return MAINTENANCE_CATEGORY_ORDER.map((cat) => ({
      category: cat,
      label: MAINTENANCE_CATEGORY_LABELS[cat],
      entries: groups.get(cat) ?? [],
    })).filter((g) => g.entries.length > 0);
  }, [filtered, filters.viewMode]);

  const renderRow = ({ item, computed }: EnrichedItem) => {
    const rec = computed.latestRecord;
    return (
      <tr key={item.id} className={`maint-row ${computed.status}`}>
        <td>
          <StatusBadge computed={computed} />
        </td>
        <td>
          <div style={{ fontWeight: 600 }}>{item.name}</div>
          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
            {MAINTENANCE_CATEGORY_LABELS[item.category]}
          </div>
        </td>
        <td>
          {rec ? (
            <div>
              <div>{formatDateWithWareki(rec.performedAt)}</div>
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  marginTop: 2,
                }}
              >
                <span className={`performer-badge ${rec.performer}`}>
                  {rec.performer === 'self' ? 'セルフ' : '店舗'}
                </span>
                {rec.shopName && (
                  <span style={{ fontSize: '0.76rem', color: '#475569' }}>{rec.shopName}</span>
                )}
              </div>
            </div>
          ) : item.useFirstRegistrationAsBaseline !== false && firstRegistrationDate ? (
            <div style={{ fontSize: '0.8rem', color: '#475569' }}>
              <div>{formatDateWithWareki(firstRegistrationDate)}</div>
              <span className="status-badge unscheduled" style={{ marginTop: 2 }}>
                初度登録基準
              </span>
            </div>
          ) : (
            <span style={{ color: '#94a3b8' }}>未実施</span>
          )}
        </td>
        <td style={{ maxWidth: 220, wordBreak: 'break-word' }}>
          {item.oemSpec || <span style={{ color: '#94a3b8' }}>—</span>}
        </td>
        <td style={{ maxWidth: 200, wordBreak: 'break-word' }}>
          {item.installedPart ? (
            <span style={{ fontWeight: 500 }}>{item.installedPart}</span>
          ) : (
            <span style={{ color: '#94a3b8' }}>未登録</span>
          )}
          {(() => {
            const nextPart = item.plannedPart || computed.upcomingRecord?.partUsed;
            if (!nextPart) return null;
            const isSame = Boolean(item.installedPart) && nextPart === item.installedPart;
            return (
              <div style={{ fontSize: '0.76rem', color: '#1d4ed8', marginTop: 2 }}>
                予定: {isSame ? '現在と同じ' : nextPart}
              </div>
            );
          })()}
        </td>
        <td>
          {computed.nextDueDate && <div>{formatDateWithWareki(computed.nextDueDate)}</div>}
          {computed.nextDueKm != null && (
            <div style={{ fontSize: '0.78rem', color: '#475569' }}>
              {computed.nextDueKm.toLocaleString()} km
              {computed.activeUsageKm != null && (
                <span style={{ color: '#0e7490', marginLeft: 4 }}>
                  （実使用 {computed.activeUsageKm.toLocaleString()}km）
                </span>
              )}
            </div>
          )}
          {!computed.nextDueDate && computed.nextDueKm == null && (
            <span style={{ color: '#94a3b8' }}>—</span>
          )}
        </td>
        <td>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 6,
              width: 'max-content',
            }}
          >
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ gridColumn: '1 / -1' }}
              onClick={() => onOpenHistory(item)}
              title="整備履歴の確認・新しい記録の追加"
            >
              <History size={14} />
              履歴・記録
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenEditItem(item)}
              title="項目の規格・型番・周期を編集"
            >
              <Edit3 size={14} />
              編集
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onDuplicateItem(item)}
              title="この項目を複製して新規作成"
            >
              <Copy size={14} />
              複製
            </button>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <section className="main-card no-print">
      {/* 一覧直上の操作導線 */}
      <div className="list-top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>整備項目一覧</h2>
          <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
            表示中: {filtered.length} 件 / 全 {items.length} 件
          </span>
        </div>

        <div className="list-top-actions">
          <button type="button" className="btn btn-primary" onClick={onOpenAddItem}>
            <Plus size={16} /> 整備項目を追加
          </button>
        </div>
      </div>

      {/* フィルタ・ソート・ビュー切替 */}
      <div className="filter-bar">
        <div className="filter-search" style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#64748b' }} />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: 30 }}
            placeholder="項目名・規格・型番・店舗名で検索..."
            value={filters.search}
            onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
          />
        </div>

        <select
          aria-label="カテゴリ絞り込み"
          className="select"
          style={{ width: 'auto' }}
          value={filters.category}
          onChange={(e) =>
            onChangeFilters({
              ...filters,
              category: e.target.value as ListFilterState['category'],
            })
          }
        >
          <option value="all">全カテゴリ</option>
          {MAINTENANCE_CATEGORY_ORDER.map((cat) => (
            <option key={cat} value={cat}>
              {MAINTENANCE_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        <select
          aria-label="ステータス絞り込み"
          className="select"
          style={{ width: 'auto' }}
          value={filters.status}
          onChange={(e) => onChangeFilters({ ...filters, status: e.target.value as StatusFilter })}
        >
          <option value="all">全ステータス</option>
          <option value="action_needed">要対応・まもなくのみ</option>
          <option value="ok">正常のみ</option>
        </select>

        <select
          aria-label="実施区分絞り込み"
          className="select"
          style={{ width: 'auto' }}
          value={filters.performer}
          onChange={(e) =>
            onChangeFilters({ ...filters, performer: e.target.value as PerformerFilter })
          }
        >
          <option value="all">セルフ/店舗 すべて</option>
          <option value="self">最終がセルフ</option>
          <option value="shop">最終が店舗</option>
        </select>

        <select
          aria-label="並び替え"
          className="select"
          style={{ width: 'auto' }}
          value={filters.sortMode}
          onChange={(e) => onChangeFilters({ ...filters, sortMode: e.target.value as SortMode })}
        >
          <option value="due_asc">推奨目安が近い順</option>
          <option value="last_or_planned_desc">直近予定・推奨目安が近い順</option>
          <option value="last_desc">最終実施日が新しい順</option>
          <option value="last_asc">最終実施日が古い順</option>
          <option value="category">カテゴリ・項目順</option>
        </select>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.82rem',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={filters.showArchived}
            onChange={(e) => onChangeFilters({ ...filters, showArchived: e.target.checked })}
          />
          アーカイブを表示
        </label>

        <div style={{ display: 'inline-flex', gap: 4 }}>
          <button
            type="button"
            className={`btn btn-sm ${filters.viewMode === 'flat' ? 'btn-primary' : ''}`}
            onClick={() => onChangeFilters({ ...filters, viewMode: 'flat' })}
            title="統合一覧表示"
          >
            <List size={14} />
            統合
          </button>
          <button
            type="button"
            className={`btn btn-sm ${filters.viewMode === 'grouped' ? 'btn-primary' : ''}`}
            onClick={() => onChangeFilters({ ...filters, viewMode: 'grouped' })}
            title="カテゴリ別表示"
          >
            <Layers size={14} />
            カテゴリ別
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ padding: '28px 16px', textAlign: 'center', color: '#64748b' }}>
          条件に一致する整備項目がありません。
        </div>
      ) : (
        <>
          {/* PC幅テーブル */}
          <div className="table-wrap">
            <table className="maint-table">
              <thead>
                <tr>
                  <th>ステータス</th>
                  <th>整備項目</th>
                  <th>最終実施</th>
                  <th>純正規格 (OEM)</th>
                  <th>現在の製品・型番</th>
                  <th>推奨目安</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {grouped
                  ? grouped.map((g) => (
                      <Fragment key={`group-${g.category}`}>
                        <tr>
                          <td colSpan={7} className="category-group-header">
                            {g.label}（{g.entries.length}件）
                          </td>
                        </tr>
                        {g.entries.map(renderRow)}
                      </Fragment>
                    ))
                  : filtered.map(renderRow)}
              </tbody>
            </table>
          </div>

          {/* 狭幅コンパクトカードリスト (<= 1100px) */}
          <div className="card-list-narrow">
            {filtered.map(({ item, computed }) => {
              const rec = computed.latestRecord;
              return (
                <article key={item.id} className={`narrow-card ${computed.status}`}>
                  <div className="narrow-card-head">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{item.name}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                        {MAINTENANCE_CATEGORY_LABELS[item.category]}
                      </div>
                    </div>
                    <StatusBadge computed={computed} />
                  </div>

                  <div className="narrow-card-grid">
                    <div className="narrow-card-pair">
                      <div className="narrow-card-kv">
                        <span className="narrow-card-label">最終実施</span>
                        <span className="narrow-card-val">
                          {rec ? (
                            <>
                              {formatDateWithWareki(rec.performedAt)}{' '}
                              <span className={`performer-badge ${rec.performer}`}>
                                {rec.performer === 'self' ? 'セルフ' : '店舗'}
                              </span>
                              {rec.shopName ? ` ${rec.shopName}` : ''}
                            </>
                          ) : item.useFirstRegistrationAsBaseline !== false &&
                            firstRegistrationDate ? (
                            `${formatDateWithWareki(firstRegistrationDate)} (初度登録)`
                          ) : (
                            '未実施'
                          )}
                        </span>
                      </div>
                      <div className="narrow-card-kv">
                        <span className="narrow-card-label">推奨目安</span>
                        <span className="narrow-card-val">
                          {computed.nextDueDate ? formatDateWithWareki(computed.nextDueDate) : '—'}
                          {computed.nextDueKm != null
                            ? ` / ${computed.nextDueKm.toLocaleString()}km`
                            : ''}
                        </span>
                      </div>
                    </div>

                    <div className="narrow-card-kv">
                      <span className="narrow-card-label">純正規格</span>
                      <span className="narrow-card-val">{item.oemSpec || '—'}</span>
                    </div>

                    <div className="narrow-card-kv">
                      <span className="narrow-card-label">現在の製品・型番</span>
                      <span className="narrow-card-val">
                        {item.installedPart || '未登録'}
                        {(() => {
                          const nextPart = item.plannedPart || computed.upcomingRecord?.partUsed;
                          if (!nextPart) return null;
                          const isSame =
                            Boolean(item.installedPart) && nextPart === item.installedPart;
                          return (
                            <span style={{ color: '#1d4ed8', marginLeft: 8 }}>
                              （予定: {isSame ? '現在と同じ' : nextPart}）
                            </span>
                          );
                        })()}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onOpenHistory(item)}
                    >
                      <History size={14} />
                      履歴・記録
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenEditItem(item)}
                    >
                      <Edit3 size={14} />
                      編集
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onDuplicateItem(item)}
                    >
                      <Copy size={14} />
                      複製
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
