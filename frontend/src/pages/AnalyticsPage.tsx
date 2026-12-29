import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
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
import { Card } from '../components/ui';
import { DynamicIcon } from '../components/Icon';

type RangeTab = 'week' | 'month' | 'year' | 'custom';

export function AnalyticsPage() {
  const { user } = useAuth();
  const tz = user?.timezone || 'Asia/Jakarta';
  const todayKey = getDateKeyInTz(new Date(), tz);

  const [range, setRange] = useState<RangeTab>('month');
  const [period, setPeriod] = useState(() => getPeriodInTz(new Date(), tz));
  const [startDate, setStartDate] = useState(() => shiftDateKey(todayKey, -29));
  const [endDate, setEndDate] = useState(() => todayKey);
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('monthly');

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryBreakdownItem[]>([]);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [wallets, setWallets] = useState<WalletAnalyticsItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    const params =
      range === 'custom'
        ? { range, startDate, endDate }
        : { range, period };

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
  }, [loadAnalytics]);

  const subtitleLabel =
    range === 'month'
      ? formatPeriodLabel(period)
      : range === 'year'
        ? `Year ${period.slice(0, 4)}`
        : range === 'week'
          ? 'Last 7 days'
          : `${startDate} to ${endDate}`;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {subtitleLabel}
            {overview?.isPartialMonth ? ' · Month in progress' : ''}
          </p>
        </div>

        {range === 'month' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setPeriod((p) => getPreviousPeriod(p))}
              className="w-9 h-9 rounded-xl border flex items-center justify-center"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setPeriod((p) => getNextPeriod(p))}
              className="w-9 h-9 rounded-xl border flex items-center justify-center"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </header>

      {/* Segmented Range Selector matching Reference Screen 03 */}
      <div
        className="grid grid-cols-4 gap-1 p-1 rounded-2xl border"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        {(['week', 'month', 'year', 'custom'] as RangeTab[]).map((tab) => {
          const active = range === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setRange(tab)}
              className="min-h-[38px] rounded-xl text-xs font-semibold capitalize transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {range === 'custom' && (
        <Card className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="an-start" className="text-xs" style={{ color: 'var(--text-secondary)' }}>Start</label>
            <input
              id="an-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[42px] px-2.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="an-end" className="text-xs" style={{ color: 'var(--text-secondary)' }}>End</label>
            <input
              id="an-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[42px] px-2.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
        </Card>
      )}

      {/* Total Expenses & Cash Flow Summary */}
      <Card elevated className="p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Total Expenses</p>
            {loading ? (
              <div className="skeleton-block h-9 w-40 mt-1" />
            ) : (
              <div className="text-3xl font-bold tabular-nums mt-1">
                {formatIDR(overview?.totalExpense ?? 0)}
              </div>
            )}
          </div>
          {overview && overview.expenseChangePercent !== null && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold tabular-nums"
              style={{
                backgroundColor:
                  overview.expenseChangePercent > 0
                    ? 'var(--color-danger-bg)'
                    : 'var(--bg-surface)',
                color:
                  overview.expenseChangePercent > 0
                    ? 'var(--color-expense)'
                    : 'var(--color-income)',
              }}
            >
              {overview.expenseChangePercent > 0 ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" />
              )}
              {overview.expenseChangePercent > 0 ? '+' : ''}
              {overview.expenseChangePercent}% vs prev
            </span>
          )}
        </div>

        <div className="mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
          <span style={{ color: 'var(--text-secondary)' }}>
            Income:{' '}
            <strong className="tabular-nums" style={{ color: 'var(--color-income)' }}>
              {formatIDR(overview?.totalIncome ?? 0)}
            </strong>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            Net cash flow:{' '}
            <strong
              className="tabular-nums"
              style={{
                color:
                  (overview?.netCashFlow ?? 0) >= 0 ? 'var(--color-income)' : 'var(--color-expense)',
              }}
            >
              {formatIDR(overview?.netCashFlow ?? 0, { signed: true })}
            </strong>
          </span>
        </div>
      </Card>

      {/* Spending Breakdown Donut + Category List */}
      <Card>
        <h2 className="text-sm font-semibold mb-3">Spending Breakdown</h2>

        {loading ? (
          <div className="skeleton-block h-48 w-full" />
        ) : categories.length === 0 ? (
          <p className="text-sm py-8 text-center" style={{ color: 'var(--text-secondary)' }}>
            No expenses recorded in this period. Transfers are excluded from spending.
          </p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="relative h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categories}
                    dataKey="total"
                    nameKey="categoryName"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={88}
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
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 12,
                      fontSize: 12,
                      color: 'var(--text-main)',
                    }}
                    formatter={(val: number) => [formatIDR(val), 'Spent']}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-base font-bold tabular-nums">
                  {formatIDR(overview?.totalExpense ?? 0, { compact: (overview?.totalExpense ?? 0) >= 10_000_000 })}
                </span>
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Total
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {categories.map((cat) => (
                <div key={cat.categoryName} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <DynamicIcon
                        name={cat.categoryIcon}
                        className="w-4 h-4 shrink-0"
                        style={{ color: cat.categoryColor || 'var(--accent-primary)' }}
                      />
                      <span className="truncate font-medium">{cat.categoryName}</span>
                    </div>
                    <div className="tabular-nums text-xs sm:text-sm shrink-0">
                      <span className="font-semibold">{formatIDR(cat.total)}</span>{' '}
                      <span style={{ color: 'var(--text-secondary)' }}>({cat.percentage}%)</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-input)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(2, cat.percentage)}%`,
                        backgroundColor: cat.categoryColor || 'var(--accent-primary)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Income vs Expenses Trend */}
      <Card>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold">Income vs Expenses</h2>
            <div className="flex items-center gap-3 text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--color-income)' }} />
                Income
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--color-expense)' }} />
                Expenses
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize"
                style={{
                  backgroundColor: granularity === g ? 'var(--bg-card)' : 'transparent',
                  color: granularity === g ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trends} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                tickFormatter={(v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}k`)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  fontSize: 12,
                  color: 'var(--text-main)',
                }}
                formatter={(val: number, name: string) => [
                  formatIDR(val),
                  name === 'income' ? 'Income' : 'Expenses',
                ]}
              />
              <Area
                type="monotone"
                dataKey="income"
                stroke="#A5E9B5"
                fill="#A5E9B5"
                fillOpacity={0.14}
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="expense"
                stroke="#F0B2A4"
                fill="#F0B2A4"
                fillOpacity={0.18}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Deterministic Financial Insights */}
      {overview && (
        <Card>
          <h2 className="text-sm font-semibold mb-3">Key Insights</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl p-3 border" style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}>
              <div style={{ color: 'var(--text-secondary)' }}>Largest Category</div>
              <div className="font-semibold text-sm mt-1 truncate">
                {overview.largestCategory ? overview.largestCategory.name : '—'}
              </div>
              <div className="tabular-nums mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {overview.largestCategory
                  ? `${formatIDR(overview.largestCategory.amount)} (${overview.largestCategory.percentage}%)`
                  : 'No expenses'}
              </div>
            </div>

            <div className="rounded-xl p-3 border" style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}>
              <div style={{ color: 'var(--text-secondary)' }}>Avg Recorded Day</div>
              <div className="font-semibold text-sm tabular-nums mt-1">
                {overview.averageDailySpending !== null ? formatIDR(overview.averageDailySpending) : '—'}
              </div>
              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Across {overview.recordedDaysCount} active {overview.recordedDaysCount === 1 ? 'day' : 'days'}
              </div>
            </div>

            <div className="rounded-xl p-3 border" style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}>
              <div style={{ color: 'var(--text-secondary)' }}>Largest Expense</div>
              <div className="font-semibold text-sm tabular-nums mt-1">
                {overview.largestExpense ? formatIDR(overview.largestExpense.amount) : '—'}
              </div>
              <div className="truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {overview.largestExpense ? overview.largestExpense.merchant : 'No expenses'}
              </div>
            </div>

            <div className="rounded-xl p-3 border" style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}>
              <div style={{ color: 'var(--text-secondary)' }}>Most Frequent</div>
              <div className="font-semibold text-sm truncate mt-1">
                {overview.mostFrequentMerchant ? overview.mostFrequentMerchant.merchant : '—'}
              </div>
              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {overview.mostFrequentMerchant
                  ? `${overview.mostFrequentMerchant.count}× (${formatIDR(overview.mostFrequentMerchant.totalAmount)})`
                  : 'No data'}
              </div>
            </div>

            <div className="rounded-xl p-3 border" style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}>
              <div style={{ color: 'var(--text-secondary)' }}>Highest Spending Day</div>
              <div className="font-semibold text-sm tabular-nums mt-1">
                {overview.highestSpendingDay ? formatIDR(overview.highestSpendingDay.amount) : '—'}
              </div>
              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {overview.highestSpendingDay ? overview.highestSpendingDay.date : 'No expenses'}
              </div>
            </div>

            <div className="rounded-xl p-3 border" style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}>
              <div style={{ color: 'var(--text-secondary)' }}>Transactions</div>
              <div className="font-semibold text-sm tabular-nums mt-1">
                {overview.transactionCount} total
              </div>
              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {overview.budgetUtilization
                  ? `Budget ${overview.budgetUtilization.utilizationPercent}% used`
                  : `${overview.expenseCount} expenses`}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Spending by Wallet */}
      {wallets.length > 0 && (
        <Card>
          <h2 className="text-sm font-semibold mb-2">Spending by Wallet</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {wallets.map((w) => (
              <div key={w.walletId} className="py-2.5 flex items-center justify-between text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <DynamicIcon name={w.icon} className="w-4 h-4 shrink-0" style={{ color: w.color }} />
                  <div className="min-w-0">
                    <div className="font-medium truncate">{w.walletName}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {w.transactionCount} tx · Bal {formatIDR(w.currentBalance)}
                    </div>
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <div className="font-semibold" style={{ color: 'var(--color-expense)' }}>
                    {formatIDR(w.expense)}
                  </div>
                  {w.income > 0 && (
                    <div className="text-[11px]" style={{ color: 'var(--color-income)' }}>
                      +{formatIDR(w.income)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
