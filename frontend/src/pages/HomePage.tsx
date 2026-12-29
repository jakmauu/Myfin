import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  RefreshCw,
  ScanLine,
  Settings,
  Wallet as WalletIcon,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import type { AnalyticsOverview, Transaction, Wallet } from '@myfin/shared';
import { formatIDR, formatPeriodLabel, getPeriodInTz } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { Button, Card, EmptyState } from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { TransactionRow } from '../components/TransactionRow';

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [ov, wRes, txRes] = await Promise.all([
        api.getAnalyticsOverview({ range: 'month', period: currentPeriod }),
        api.listWallets(false),
        api.listTransactions({ limit: 5, sort: 'newest' }),
      ]);
      setOverview(ov);
      setWallets(wRes.wallets);
      setRecentTx(txRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [currentPeriod]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const last7Total = overview
    ? overview.last7Days.reduce((sum, d) => sum + d.expense, 0)
    : 0;
  const max7Day = overview
    ? Math.max(...overview.last7Days.map((d) => d.expense), 1)
    : 1;

  return (
    <div className="flex flex-col gap-4">
      {/* Header matching reference UI */}
      <header className="flex items-center justify-between pt-1">
        <div>
          <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            {formatPeriodLabel(currentPeriod)}
          </p>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">MYFIN</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/settings')}
            aria-label="Open settings"
            className="w-11 h-11 rounded-2xl border flex items-center justify-center transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {error && (
        <Card style={{ borderColor: 'var(--color-danger-border)', backgroundColor: 'var(--color-danger-bg)' }}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm" style={{ color: 'var(--color-expense)' }}>{error}</p>
            <Button size="sm" variant="secondary" onClick={() => void loadData()}>
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </Button>
          </div>
        </Card>
      )}

      {/* Total Balance Hero Card */}
      <Card elevated className="p-5">
        <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Total Balance
        </p>
        {loading ? (
          <div className="skeleton-block h-10 w-48 mt-2 mb-5" />
        ) : (
          <div className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums mt-1.5 mb-5">
            {formatIDR(overview?.totalBalance ?? 0)}
          </div>
        )}

        <div
          className="grid grid-cols-2 gap-3 pt-4 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <ArrowDownLeft className="w-3.5 h-3.5" style={{ color: 'var(--color-income)' }} />
              <span>Income</span>
            </div>
            {loading ? (
              <div className="skeleton-block h-5 w-24 mt-1.5" />
            ) : (
              <div
                className="text-base font-semibold tabular-nums mt-1"
                style={{ color: 'var(--color-income)' }}
              >
                {formatIDR(overview?.totalIncome ?? 0)}
              </div>
            )}
          </div>

          <div className="border-l pl-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <ArrowUpRight className="w-3.5 h-3.5" style={{ color: 'var(--color-expense)' }} />
              <span>Expenses</span>
            </div>
            {loading ? (
              <div className="skeleton-block h-5 w-24 mt-1.5" />
            ) : (
              <div
                className="text-base font-semibold tabular-nums mt-1"
                style={{ color: 'var(--color-expense)' }}
              >
                {formatIDR(overview?.totalExpense ?? 0)}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Primary Quick Actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/transactions/new')}
          className="min-h-[54px] rounded-2xl border px-4 py-3 flex items-center justify-center gap-2 font-semibold text-sm transition-opacity active:opacity-80"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-main)',
          }}
        >
          <Plus className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <span>Add Expense</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/scan')}
          className="min-h-[54px] rounded-2xl border px-4 py-3 flex items-center justify-center gap-2 font-semibold text-sm transition-opacity active:opacity-80"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-main)',
          }}
        >
          <ScanLine className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <span>Scan Receipt</span>
        </button>
      </div>

      {/* Spending Activity (Last 7d) */}
      <Card>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold">Spending Activity</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Last 7 days
            </p>
          </div>
          <div className="text-sm font-semibold tabular-nums">
            {formatIDR(last7Total)}
          </div>
        </div>

        {loading ? (
          <div className="skeleton-block h-32 w-full" />
        ) : (
          <div className="h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overview?.last7Days ?? []}
                margin={{ top: 6, right: 2, left: 2, bottom: 0 }}
              >
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(185, 237, 200, 0.06)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: 'var(--text-main)',
                  }}
                  formatter={(value: number) => [formatIDR(value), 'Spent']}
                />
                <Bar dataKey="expense" radius={[6, 6, 4, 4]} maxBarSize={24} isAnimationActive={false}>
                  {(overview?.last7Days ?? []).map((entry, idx) => (
                    <Cell
                      key={entry.date}
                      fill={
                        entry.expense > 0 && entry.expense >= max7Day * 0.75
                          ? '#B9EDC8'
                          : idx === (overview?.last7Days.length ?? 1) - 1
                            ? '#A5E9B5'
                            : '#58836A'
                      }
                      fillOpacity={entry.expense === 0 ? 0.22 : 0.92}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Wallets Overview */}
      <Card>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold">Wallets</h2>
          <Link
            to="/wallets"
            className="text-xs font-medium px-2 py-1 -mr-2 rounded-lg"
            style={{ color: 'var(--accent-primary)' }}
          >
            See All
          </Link>
        </div>

        {loading ? (
          <div className="flex flex-col gap-2.5">
            <div className="skeleton-block h-11 w-full" />
            <div className="skeleton-block h-11 w-full" />
          </div>
        ) : wallets.length === 0 ? (
          <div className="py-3 text-center">
            <p className="text-sm mb-3" style={{ color: 'var(--text-secondary)' }}>
              Add your bank, e-wallet, or cash wallet to track balances.
            </p>
            <Button size="sm" onClick={() => navigate('/wallets')}>
              <WalletIcon className="w-4 h-4" /> Create First Wallet
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {wallets.slice(0, 4).map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => navigate(`/wallets/${w.id}`)}
                className="w-full flex items-center justify-between py-2.5 px-2 -mx-2 rounded-xl hover:bg-white/[0.03] min-h-[48px] text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-card)', color: w.color || 'var(--accent-primary)' }}
                  >
                    <DynamicIcon name={w.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{w.name}</div>
                    <div className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                      {w.type}
                    </div>
                  </div>
                </div>
                <div className="text-sm font-semibold tabular-nums shrink-0">
                  {formatIDR(w.currentBalance)}
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Recent Transactions */}
      <Card>
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-sm font-semibold">Recent Transactions</h2>
          <Link
            to="/transactions"
            className="text-xs font-medium px-2 py-1 -mr-2 rounded-lg"
            style={{ color: 'var(--accent-primary)' }}
          >
            See All
          </Link>
        </div>

        {loading ? (
          <div className="flex flex-col gap-2.5 mt-2">
            <div className="skeleton-block h-12 w-full" />
            <div className="skeleton-block h-12 w-full" />
          </div>
        ) : recentTx.length === 0 ? (
          <EmptyState
            icon={<Plus className="w-5 h-5" />}
            title="No transactions yet"
            description="Record your first expense, income, or scan a receipt."
            action={
              <Button size="sm" onClick={() => navigate('/transactions/new')}>
                Add Transaction
              </Button>
            }
          />
        ) : (
          <div>
            {recentTx.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                onClick={() => navigate(`/transactions/edit/${tx.id}`)}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
