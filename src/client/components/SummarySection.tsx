import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeCategoryExpenses,
  computeMonthlyExpenses,
  computeVehicleSummary,
} from '../../shared/summary.js';
import type { AppSettings, MaintenanceItem, MaintenanceRecord } from '../../shared/types.js';

interface SummarySectionProps {
  isOpen: boolean;
  onToggle: () => void;
  items: MaintenanceItem[];
  records: MaintenanceRecord[];
  currentOdometerKm?: number;
  firstRegistrationDate?: string;
  settings: AppSettings;
}

export function SummarySection({
  isOpen,
  onToggle,
  items,
  records,
  currentOdometerKm,
  firstRegistrationDate,
  settings,
}: SummarySectionProps) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [chartMode, setChartMode] = useState<'monthly' | 'category'>('monthly');

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    for (const r of records) {
      const y = Number(r.performedAt.slice(0, 4));
      if (Number.isInteger(y) && y > 1990) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [records, currentYear]);

  const summary = useMemo(
    () =>
      computeVehicleSummary(
        items,
        records,
        currentOdometerKm,
        settings,
        undefined,
        selectedYear,
        firstRegistrationDate,
      ),
    [items, records, currentOdometerKm, settings, selectedYear, firstRegistrationDate],
  );

  const monthlyData = useMemo(
    () => computeMonthlyExpenses(records, selectedYear),
    [records, selectedYear],
  );

  const categoryData = useMemo(
    () => computeCategoryExpenses(items, records, selectedYear).filter((c) => c.count > 0),
    [items, records, selectedYear],
  );

  const chartData = useMemo(
    () =>
      (chartMode === 'monthly' ? monthlyData : categoryData).map((d) => ({
        label: d.label,
        selfYen: d.selfYen,
        shopYen: d.shopYen,
      })),
    [chartMode, monthlyData, categoryData],
  );

  return (
    <section className="collapsible-card no-print">
      <button type="button" className="collapsible-header" onClick={onToggle}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <BarChart3 size={18} color="#2563eb" />
          サマリー・整備費用グラフ
          <span style={{ fontSize: '0.8rem', fontWeight: 500, color: '#64748b' }}>
            （期限超過 {summary.overdueCount}件 / まもなく {summary.dueSoonCount}件 / {selectedYear}
            年 ¥{summary.annualCostTotal.toLocaleString()}）
          </span>
        </span>
        {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
      </button>

      {isOpen && (
        <div className="collapsible-body">
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">管理項目数</div>
              <div className="kpi-value">{summary.totalActiveItems} 件</div>
              <div className="kpi-sub">アーカイブ: {summary.archivedItems} 件</div>
            </div>
            <div className="kpi-card overdue">
              <div className="kpi-label">期限超過（要対応）</div>
              <div className="kpi-value">{summary.overdueCount} 件</div>
              <div className="kpi-sub">予定日または予定 km を超過</div>
            </div>
            <div className="kpi-card due-soon">
              <div className="kpi-label">まもなく時期</div>
              <div className="kpi-value">{summary.dueSoonCount} 件</div>
              <div className="kpi-sub">
                {settings.dueSoonDays}日以内 / {settings.dueSoonKm}km以内
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{selectedYear}年 メンテナンス費用</div>
              <div className="kpi-value">¥{summary.annualCostTotal.toLocaleString()}</div>
              <div className="kpi-sub">
                セルフ ¥{summary.annualCostSelf.toLocaleString()} ／ 店舗 ¥
                {summary.annualCostShop.toLocaleString()}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${chartMode === 'monthly' ? 'btn-primary' : ''}`}
                onClick={() => setChartMode('monthly')}
              >
                月別推移
              </button>
              <button
                type="button"
                className={`btn btn-sm ${chartMode === 'category' ? 'btn-primary' : ''}`}
                onClick={() => setChartMode('category')}
              >
                カテゴリ別内訳
              </button>
            </div>

            <select
              aria-label="集計年"
              className="select"
              style={{ width: 'auto' }}
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}年
                </option>
              ))}
            </select>
          </div>

          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis
                  tick={{ fontSize: 12 }}
                  tickFormatter={(v: number) => `¥${v.toLocaleString()}`}
                />
                <Tooltip
                  itemSorter={(item) => -Number(item.value ?? 0)}
                  formatter={(value) => `¥${Number(value ?? 0).toLocaleString()}`}
                />
                <Legend />
                <Bar dataKey="shopYen" name="店舗 (円)" stackId="cost" fill="#7c3aed" />
                <Bar dataKey="selfYen" name="セルフ (円)" stackId="cost" fill="#0891b2" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}
