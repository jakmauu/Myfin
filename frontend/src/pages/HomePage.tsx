import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Calendar,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  ScanLine,
  Target,
  TrendingUp,
  Wallet as WalletIcon,
} from 'lucide-react';
import type {
  AnalyticsOverview,
  BudgetsResponse,
  SavingGoalsResponse,
  ScheduledBillsResponse,
  SpendingPaceResponse,
  Transaction,
  Wallet,
} from '@myfin/shared';
import { formatIDR, formatPeriodLabel, getPeriodInTz } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { Button, Card, EmptyState, Meter, PageHeader, QuickLink } from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';
import { TransactionRow } from '../components/TransactionRow';

export function HomePage() {
  const { user, hideBalance, toggleHideBalance, dataVersion } = useAuth();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [budgets, setBudgets] = useState<BudgetsResponse | null>(null);
  const [pace, setPace] = useState<SpendingPaceResponse | null>(null);
  const [goals, setGoals] = useState<SavingGoalsResponse | null>(null);
  const [bills, setBills] = useState<ScheduledBillsResponse | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(-1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [ov, bRes, pRes, gRes, billRes, wRes, txRes] = await Promise.all([
        api.getAnalyticsOverview({ range: 'month', period: currentPeriod }),
        api.getBudgets(currentPeriod),
        api.getSpendingPace(currentPeriod),
        api.listGoals(),
        api.listBills(),
        api.listWallets(false),
        api.listTransactions({ limit: 5, sort: 'newest' }),
      ]);
      setOverview(ov);
      setBudgets(bRes);
      setPace(pRes);
      setGoals(gRes);
      setBills(billRes);
      setWallets(wRes.wallets);
      setRecentTx(txRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dashboard.');
    } finally {
      setLoading(false);
    }
  }, [currentPeriod]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataVersion]);

  const last7Days = overview?.last7Days ?? [];
  const last7Total = last7Days.reduce((s, d) => s + d.expense, 0);
  const max7Day = Math.max(1, ...last7Days.map((d) => d.expense));

  const overallBudget = budgets?.overall;
  const budgetLimit = overallBudget?.amount ?? 0;
  const budgetUsed = budgets?.totalSpent ?? overview?.totalExpense ?? 0;
  const budgetPct = budgetLimit > 0 ? Math.round((budgetUsed / budgetLimit) * 100) : 0;

  return (
    <div>
      <PageHeader title="My Finance." subtitle={formatPeriodLabel(currentPeriod)} />

      {error && (
        <Card
          className="mb-4"
          style={{
            borderColor: 'var(--color-danger-border)',
            backgroundColor: 'var(--color-danger-bg)',
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm negative">{error}</p>
            <Button size="sm" variant="secondary" onClick={() => void loadData()}>
              <RefreshCw className="w-3.5 h-3.5" /> Coba lagi
            </Button>
          </div>
        </Card>
      )}

      <div className="mf-home-grid page-enter">
        {/* Hero Column + Tactile Quick Actions */}
        <div className="mf-hero-wrap">
          <section className="mf-hero">
            <div className="mf-hero-top">
              <span className="mf-hero-label">Total saldo tercatat</span>
              <button
                type="button"
                onClick={toggleHideBalance}
                aria-label={hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
                className="mf-icon-btn"
              >
                {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {loading ? (
              <div className="skeleton-block h-11 w-52 my-3" />
            ) : (
              <div className="mf-balance">
                <RollingAmount
                  value={overview?.totalBalance ?? 0}
                  masked={hideBalance}
                  maskedText="Rp •••••••"
                />
              </div>
            )}

            <div className="mf-hero-stats">
              <div className="mf-hero-stat">
                <small>
                  <ArrowDownLeft className="w-3.5 h-3.5" /> Pemasukan bulan ini
                </small>
                {loading ? (
                  <div className="skeleton-block h-6 w-28 mt-1.5" />
                ) : (
                  <strong className="positive mono">
                    <RollingAmount value={overview?.totalIncome ?? 0} />
                  </strong>
                )}
              </div>

              <div className="mf-hero-stat">
                <small>
                  <ArrowUpRight className="w-3.5 h-3.5" /> Pengeluaran bulan ini
                </small>
                {loading ? (
                  <div className="skeleton-block h-6 w-28 mt-1.5" />
                ) : (
                  <strong className="negative mono">
                    <RollingAmount value={overview?.totalExpense ?? 0} />
                  </strong>
                )}
              </div>
            </div>
          </section>

          <div className="mf-quick-actions">
            <button
              type="button"
              onClick={() => navigate('/transactions/new')}
              className="mf-btn primary mf-quick"
            >
              <div className="ico-disc">
                <Plus className="w-4 h-4" />
              </div>
              <span>Catat transaksi</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/scan')}
              className="mf-btn mf-quick scan"
            >
              <div className="ico-disc">
                <ScanLine className="w-4 h-4" />
              </div>
              <span>Scan bukti bayar</span>
            </button>
          </div>
        </div>

        {/* Monthly Budget Summary Card */}
        <section className="mf-panel mf-budget-panel flex flex-col justify-between min-h-full">
          <div>
            <div className="mf-panel-head">
              <h2>Budget bulan ini</h2>
              <Link to="/budgets" className="mf-link">
                Kelola <ChevronRight className="w-4 h-4" />
              </Link>
            </div>

            {loading ? (
              <div className="skeleton-block h-20 w-full" />
            ) : (
              <>
                <div className="mf-big-stat">
                  <RollingAmount value={budgetUsed} />
                </div>
                <div className="mf-caption-row mb-4">
                  <span>Terpakai</span>
                  <span>{budgetLimit > 0 ? `${formatIDR(budgetLimit)} limit` : 'Belum diatur'}</span>
                </div>

                {budgetLimit > 0 ? (
                  <>
                    <Meter value={budgetUsed} limit={budgetLimit} label="Budget bulan ini" />
                    <div className="mf-caption-row">
                      <span>{budgetPct}% terpakai</span>
                      <span className={budgetUsed > budgetLimit ? 'negative' : 'positive'}>
                        {budgetUsed > budgetLimit
                          ? `Melebihi ${formatIDR(budgetUsed - budgetLimit)}`
                          : `Sisa ${formatIDR(budgetLimit - budgetUsed)}`}
                      </span>
                    </div>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => navigate('/budgets')}>
                    <Plus className="w-4 h-4" /> Atur budget
                  </Button>
                )}
              </>
            )}
          </div>

          <div
            className="flex items-center gap-2.5 pt-3.5 mt-5 border-t"
            style={{ borderColor: 'var(--line)' }}
          >
            <div className="mf-row-icon !w-9 !h-9">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              {overview?.largestCategory ? (
                <>
                  Pos terbesar:{' '}
                  <strong style={{ color: 'var(--text)' }}>{overview.largestCategory.name}</strong>
                  <br />
                  {overview.largestCategory.percentage}% dari pengeluaran bulan ini
                </>
              ) : (
                'Belum ada pengeluaran bulan ini.'
              )}
            </div>
          </div>
        </section>

        {/* 7-Day Interactive Tactile Bar Chart */}
        <section className="mf-panel mf-activity-panel">
          <div className="mf-panel-head">
            <div>
              <h2>Aktivitas pengeluaran</h2>
              <small>7 hari terakhir · ketuk batang</small>
            </div>
            <strong className="mono text-sm">{formatIDR(last7Total)}</strong>
          </div>

          {loading ? (
            <div className="skeleton-block h-36 w-full" />
          ) : (
            <div className="mf-chart" aria-label="Grafik pengeluaran 7 hari terakhir">
              {last7Days.map((day, idx) => {
                const heightPct = day.expense > 0 ? Math.max(4, (day.expense / max7Day) * 100) : 0;
                const isSelected = selectedDayIdx === idx;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDayIdx(isSelected ? -1 : idx)}
                    className={`mf-chart-item ${isSelected ? 'selected' : ''}`}
                    aria-label={`${day.label} ${formatIDR(day.expense)}`}
                  >
                    <div className="mf-chart-slot">
                      <div
                        className="mf-bar"
                        style={
                          {
                            '--h': `${heightPct}%`,
                            ...(heightPct === 0 ? { border: 0, boxShadow: 'none' } : {}),
                          } as React.CSSProperties
                        }
                      />
                    </div>
                    <span>{day.label}</span>
                    <div className="mf-chart-tip">{formatIDR(day.expense)}</div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Wallets Overview */}
        <section className="mf-panel mf-wallet-panel">
          <div className="mf-panel-head">
            <div>
              <h2>Dompet</h2>
              <small>{wallets.length} dompet tercatat</small>
            </div>
            <Link to="/wallets" className="mf-link">
              Kelola <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loading ? (
            <div className="flex flex-col gap-2.5">
              <div className="skeleton-block h-12 w-full" />
              <div className="skeleton-block h-12 w-full" />
            </div>
          ) : wallets.length === 0 ? (
            <EmptyState
              icon={<WalletIcon className="w-5 h-5" />}
              title="Belum ada dompet"
              description="Tambahkan rekening bank, e-wallet, atau tunai untuk melacak saldo."
              action={
                <Button size="sm" onClick={() => navigate('/wallets')}>
                  <Plus className="w-4 h-4" /> Tambah dompet
                </Button>
              }
            />
          ) : (
            <div>
              {wallets.slice(0, 4).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => navigate(`/wallets/${w.id}`)}
                  className="mf-row"
                >
                  <div
                    className="mf-row-icon"
                    style={{ color: w.color || 'var(--accent)' }}
                  >
                    <DynamicIcon name={w.icon} className="w-[19px] h-[19px]" />
                  </div>
                  <div className="mf-row-body">
                    <div className="mf-row-title">{w.name}</div>
                    <div className="mf-row-sub uppercase">{w.type}</div>
                  </div>
                  <div className="mf-row-amount mono">
                    {hideBalance ? '••••••' : formatIDR(w.currentBalance)}
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Insight & Planning Quick Access */}
        <section className="mf-panel mf-wide mf-insight-panel">
          <div className="mf-panel-head">
            <div>
              <h2>Insight &amp; rencana</h2>
              <small>Kelola uang dengan lebih mudah</small>
            </div>
            <Link to="/analytics" className="mf-link">
              Analitik <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="mf-home-insights">
            <QuickLink
              to="/analytics/calendar"
              title="Spending calendar"
              desc="Lihat pengeluaran per tanggal"
              icon={<Calendar className="w-5 h-5" />}
            />
            <QuickLink
              to="/analytics/pace"
              title="Spending pace"
              desc={
                pace && pace.monthlyBudget > 0
                  ? `${pace.percentBudgetUsed}% budget · ${pace.percentTimeElapsed}% waktu`
                  : 'Atur target anggaran'
              }
              icon={<TrendingUp className="w-5 h-5" />}
            />
            <QuickLink
              to="/budgets/goals"
              title="Saving goals"
              desc={`${formatIDR(goals?.totalSaved ?? 0)} progres tercatat`}
              icon={<Target className="w-5 h-5" />}
            />
            <QuickLink
              to="/budgets/bills"
              title="Upcoming bills"
              desc={`${formatIDR(bills?.dueWithin7DaysTotal ?? 0)} dalam 7 hari / tertunggak`}
              icon={<Bell className="w-5 h-5" />}
            />
          </div>
        </section>

        {/* Recent Transactions */}
        <section className="mf-panel mf-wide mf-recent-panel">
          <div className="mf-panel-head">
            <h2>Transaksi terbaru</h2>
            <Link to="/transactions" className="mf-link">
              Lihat semua <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loading ? (
            <div className="flex flex-col gap-2.5">
              <div className="skeleton-block h-12 w-full" />
              <div className="skeleton-block h-12 w-full" />
            </div>
          ) : recentTx.length === 0 ? (
            <EmptyState
              icon={<Plus className="w-5 h-5" />}
              title="Belum ada transaksi"
              description="Catat pengeluaran, pemasukan, atau scan struk pertama Anda."
              action={
                <Button size="sm" onClick={() => navigate('/transactions/new')}>
                  <Plus className="w-4 h-4" /> Catat transaksi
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
        </section>
      </div>
    </div>
  );
}
