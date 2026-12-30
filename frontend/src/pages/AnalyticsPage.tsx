import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Flame, Receipt, Store, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AnalyticsOverview,
  CategoryBreakdownItem,
  TrendPoint,
  WalletAnalyticsItem,
} from '@myfin/shared';
import {
  formatIDR,
  formatPeriodLabel,
  getDateKeyInTz,
  getNextPeriod,
  getPeriodInTz,
  getPreviousPeriod,
  shiftDateKey,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { InsightSubTabs, Meter, MonthControls, PageHeader } from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';

type RangeTab = 'week' | 'month' | 'year' | 'custom';

export function AnalyticsPage() {
  const { user, dataVersion } = useAuth();
  const tz = user?.timezone || 'Asia/Jakarta';
  const todayKey = getDateKeyInTz(new Date(), tz);
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [range, setRange] = useState<RangeTab>('month');
  const [period, setPeriod] = useState(() => currentPeriod);
  const [startDate, setStartDate] = useState(() => shiftDateKey(todayKey, -29));
  const [endDate, setEndDate] = useState(() => todayKey);
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryBreakdownItem[]>([]);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [wallets, setWallets] = useState<WalletAnalyticsItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    const params = range === 'custom' ? { range, startDate, endDate } : { range, period };

    try {
      const [ov, catRes, trRes, wRes] = await Promise.all([
        api.getAnalyticsOverview(params),
        api.getAnalyticsCategories(params),
        api.getAnalyticsTrends({ ...params, granularity }),
        api.getAnalyticsWallets(params),
      ]);
      setOverview(ov);
      setCategories(catRes.categories);
      setTrends(trRes.points);
      setWallets(wRes.wallets);
    } finally {
      setLoading(false);
    }
  }, [range, period, startDate, endDate, granularity]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics, dataVersion]);

  const subtitleLabel =
    range === 'month'
      ? `${formatPeriodLabel(period)}${overview?.isPartialMonth ? ' · Bulan berjalan' : ''}`
      : range === 'year'
        ? `Tahun ${period.slice(0, 4)}`
        : range === 'week'
          ? '7 hari terakhir'
          : `${startDate} — ${endDate}`;

  return (
    <div className="page-enter">
      <PageHeader title="Analitik" subtitle={subtitleLabel} />
      <InsightSubTabs />

      {/* Range Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="mf-seg flex-1 max-w-md" role="group" aria-label="Rentang waktu analitik">
          {(
            [
              { id: 'week', label: '7 hari' },
              { id: 'month', label: 'Bulanan' },
              { id: 'year', label: 'Tahunan' },
              { id: 'custom', label: 'Custom' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRange(tab.id)}
              className={range === tab.id ? 'active' : ''}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {range === 'month' && (
          <div className="w-full sm:w-auto sm:min-w-[260px]">
            <MonthControls
              period={period}
              maxPeriod={currentPeriod}
              onPrev={() => setPeriod((p) => getPreviousPeriod(p))}
              onNext={() => {
                if (period < currentPeriod) setPeriod((p) => getNextPeriod(p));
              }}
            />
          </div>
        )}
      </div>

      {range === 'custom' && (
        <section className="mf-panel grid grid-cols-2 gap-3 mb-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="an-start" className="text-xs" style={{ color: 'var(--muted)' }}>
              Mulai
            </label>
            <input
              id="an-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="an-end" className="text-xs" style={{ color: 'var(--muted)' }}>
              Sampai
            </label>
            <input
              id="an-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>
        </section>
      )}

      {/* 3-Column Metric Row */}
      <div className="mf-metric-row">
        <div className="mf-metric">
          <small>Pemasukan</small>
          <strong className="positive mono">
            {loading ? '—' : <RollingAmount value={overview?.totalIncome ?? 0} />}
          </strong>
        </div>
        <div className="mf-metric">
          <small>Pengeluaran</small>
          <strong className="negative mono">
            {loading ? '—' : <RollingAmount value={overview?.totalExpense ?? 0} />}
          </strong>
        </div>
        <div className="mf-metric">
          <small>Arus kas bersih</small>
          <strong
            className={`mono ${(overview?.netCashFlow ?? 0) >= 0 ? 'positive' : 'negative'}`}
          >
            {loading ? '—' : formatIDR(overview?.netCashFlow ?? 0, { signed: true })}
          </strong>
        </div>
      </div>

      <div className="mf-analytics-grid">
        {/* Donut Spending Breakdown */}
        <section className="mf-panel">
          <div className="mf-panel-head">
            <div>
              <h2>Pengeluaran per kategori</h2>
              <small>Transfer internal tidak dihitung</small>
            </div>
            {overview && overview.expenseChangePercent !== null && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold mono"
                style={{
                  backgroundColor:
                    overview.expenseChangePercent > 0
                      ? 'var(--color-danger-bg)'
                      : 'var(--surface2)',
                  color:
                    overview.expenseChangePercent > 0 ? 'var(--expense)' : 'var(--income)',
                }}
              >
                {overview.expenseChangePercent > 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                {overview.expenseChangePercent > 0 ? '+' : ''}
                {overview.expenseChangePercent}%
              </span>
            )}
          </div>

          {loading ? (
            <div className="skeleton-block h-52 w-full" />
          ) : categories.length === 0 ? (
            <p className="text-sm py-10 text-center" style={{ color: 'var(--muted)' }}>
              Belum ada pengeluaran tercatat di periode ini.
            </p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="relative h-48 w-48 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categories}
                      dataKey="total"
                      nameKey="categoryName"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {categories.map((entry) => (
                        <Cell key={entry.categoryName} fill={entry.categoryColor || '#58836A'} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--edge)',
                        borderRadius: 12,
                        fontSize: 12,
                        color: 'var(--text)',
                      }}
                      formatter={(val: number) => [formatIDR(val), 'Keluar']}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-3 text-center">
                  <span className="text-sm font-bold mono leading-tight">
                    {formatIDR(overview?.totalExpense ?? 0, {
                      compact: (overview?.totalExpense ?? 0) >= 10_000_000,
                    })}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Total
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full flex flex-col gap-2.5 min-w-0">
                {categories.slice(0, 6).map((cat) => (
                  <div key={cat.categoryName} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.categoryColor || 'var(--accent)' }}
                      />
                      <span className="truncate font-medium">{cat.categoryName}</span>
                    </div>
                    <div className="mono shrink-0">
                      <strong>{formatIDR(cat.total)}</strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>{cat.percentage}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Key Deterministic Insights */}
        <section className="mf-panel">
          <div className="mf-panel-head">
            <div>
              <h2>Ringkasan pengeluaran</h2>
              <small>Dihitung langsung dari catatan transaksi</small>
            </div>
          </div>

          {loading || !overview ? (
            <div className="flex flex-col gap-2.5">
              <div className="skeleton-block h-14 w-full" />
              <div className="skeleton-block h-14 w-full" />
              <div className="skeleton-block h-14 w-full" />
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div
                className="flex items-center gap-3 rounded-2xl border p-3"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                <div className="mf-row-icon">
                  <Flame className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                    Kategori terbesar
                  </small>
                  <strong className="text-sm truncate block">
                    {overview.largestCategory
                      ? `${overview.largestCategory.name} · ${formatIDR(overview.largestCategory.amount)} (${overview.largestCategory.percentage}%)`
                      : 'Belum ada pengeluaran'}
                  </strong>
                </div>
              </div>

              <div
                className="flex items-center gap-3 rounded-2xl border p-3"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                <div className="mf-row-icon">
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                    Rata-rata hari aktif ({overview.recordedDaysCount} hari)
                  </small>
                  <strong className="text-sm mono">
                    {overview.averageDailySpending !== null
                      ? formatIDR(overview.averageDailySpending)
                      : '—'}
                  </strong>
                </div>
              </div>

              <div
                className="flex items-center gap-3 rounded-2xl border p-3"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                <div className="mf-row-icon">
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                    Pengeluaran terbesar
                  </small>
                  <strong className="text-sm truncate block mono">
                    {overview.largestExpense
                      ? `${overview.largestExpense.merchant} · ${formatIDR(overview.largestExpense.amount)}`
                      : '—'}
                  </strong>
                </div>
              </div>

              <div
                className="flex items-center gap-3 rounded-2xl border p-3"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                <div className="mf-row-icon">
                  <Store className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                    Merchant tersering
                  </small>
                  <strong className="text-sm truncate block">
                    {overview.mostFrequentMerchant
                      ? `${overview.mostFrequentMerchant.merchant} (${overview.mostFrequentMerchant.count}× · ${formatIDR(overview.mostFrequentMerchant.totalAmount)})`
                      : '—'}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Income vs Expenses Trend */}
        <section className="mf-panel mf-wide">
          <div className="mf-panel-head flex-wrap">
            <div>
              <h2>Pemasukan vs Pengeluaran</h2>
              <div className="flex items-center gap-3 text-xs mt-1" style={{ color: 'var(--muted)' }}>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--income)' }} />
                  Pemasukan
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--expense)' }} />
                  Pengeluaran
                </span>
              </div>
            </div>

            <div className="mf-seg" role="group" aria-label="Granularitas grafik">
              {(
                [
                  { id: 'daily', label: 'Harian' },
                  { id: 'weekly', label: 'Mingguan' },
                  { id: 'monthly', label: 'Bulanan' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGranularity(g.id)}
                  className={granularity === g.id ? 'active' : ''}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trends} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--muted)', fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--soft)', fontSize: 10 }}
                  tickFormatter={(v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}rb`)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--edge)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: 'var(--text)',
                  }}
                  formatter={(val: number, name: string) => [
                    formatIDR(val),
                    name === 'income' ? 'Pemasukan' : 'Pengeluaran',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  stroke="#a5e9b5"
                  fill="#a5e9b5"
                  fillOpacity={0.14}
                  strokeWidth={2.2}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  stroke="#f0b2a4"
                  fill="#f0b2a4"
                  fillOpacity={0.18}
                  strokeWidth={2.2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Detailed Category Meters */}
        {categories.length > 0 && (
          <section className="mf-panel">
            <div className="mf-panel-head">
              <h2>Rincian kategori</h2>
            </div>
            <div className="flex flex-col gap-3.5">
              {categories.map((cat) => (
                <div key={cat.categoryName} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <DynamicIcon
                        name={cat.categoryIcon}
                        className="w-4 h-4 shrink-0"
                        style={{ color: cat.categoryColor || 'var(--accent)' }}
                      />
                      <span className="truncate font-semibold">{cat.categoryName}</span>
                    </div>
                    <div className="mono text-xs shrink-0">
                      <strong>{formatIDR(cat.total)}</strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>({cat.percentage}%)</span>
                    </div>
                  </div>
                  <Meter
                    value={cat.percentage}
                    limit={100}
                    color={cat.categoryColor || 'var(--accent)'}
                    label={cat.categoryName}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Spending by Wallet */}
        {wallets.length > 0 && (
          <section className="mf-panel">
            <div className="mf-panel-head">
              <h2>Pengeluaran per dompet</h2>
            </div>
            <div>
              {wallets.map((w) => (
                <div key={w.walletId} className="mf-row !cursor-default">
                  <div className="mf-row-icon" style={{ color: w.color || 'var(--accent)' }}>
                    <DynamicIcon name={w.icon} className="w-4 h-4" />
                  </div>
                  <div className="mf-row-body">
                    <div className="mf-row-title">{w.walletName}</div>
                    <div className="mf-row-sub">
                      {w.transactionCount} transaksi · Saldo {formatIDR(w.currentBalance)}
                    </div>
                  </div>
                  <div className="mf-row-amount mono">
                    <div className="negative">{formatIDR(w.expense)}</div>
                    {w.income > 0 && (
                      <div className="text-[11px] positive">+{formatIDR(w.income)}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
