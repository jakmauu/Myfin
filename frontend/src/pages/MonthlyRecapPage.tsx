import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileText,
  Sparkles,
} from 'lucide-react';
import type { MonthlyRecapResponse } from '@myfin/shared';
import {
  formatIDR,
  formatPeriodLabel,
  getNextPeriod,
  getPeriodInTz,
  getPreviousPeriod,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import {
  Button,
  InsightSubTabs,
  MonthControls,
  PageHeader,
} from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';
import { TransactionRow } from '../components/TransactionRow';

export function MonthlyRecapPage() {
  const { user, dataVersion } = useAuth();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [period, setPeriod] = useState(currentPeriod);
  const [recap, setRecap] = useState<MonthlyRecapResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadRecap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMonthlyRecap(period);
      setRecap(res);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadRecap();
  }, [loadRecap, dataVersion]);

  const periodLabel = formatPeriodLabel(period);

  return (
    <div>
      <PageHeader title="Monthly recap" subtitle="Financial story deterministik dari data tercatat" />
      <InsightSubTabs />

      <div className="max-w-[800px] mx-auto page-enter">
        <MonthControls
          period={period}
          maxPeriod={currentPeriod}
          onPrev={() => setPeriod((p) => getPreviousPeriod(p))}
          onNext={() => period < currentPeriod && setPeriod((p) => getNextPeriod(p))}
        />

        {loading || !recap ? (
          <div className="flex flex-col gap-4">
            <div className="skeleton-block h-52 w-full" />
            <div className="skeleton-block h-40 w-full" />
          </div>
        ) : (
          <>
            {/* Wrapped Cover */}
            <section className="mf-wrapped-cover">
              <div className="text-xs uppercase tracking-wider mb-1.5" style={{ color: '#c2e4cf' }}>
                {periodLabel}
                {recap.isPartialMonth ? ` · hari 1–${recap.elapsedDays}` : ''}
              </div>
              <h2 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight max-w-md mb-5">
                Your month in money.
              </h2>
              <small className="block text-xs" style={{ color: '#c1ddc8' }}>
                Total pengeluaran
              </small>
              <div className="text-4xl sm:text-5xl font-bold my-2 mono">
                <RollingAmount value={recap.totalExpense} />
              </div>
              <small className="text-xs" style={{ color: '#c1ddc8' }}>
                {recap.activeExpenseDays} hari dengan pengeluaran tercatat
              </small>
            </section>

            {/* 2x2 Recap Stats */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <section className="mf-panel !p-4 flex flex-col gap-2.5">
                <div className="mf-row-icon !w-10 !h-10">
                  <FileText className="w-4 h-4" />
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Total transaksi
                </small>
                <div className="text-2xl font-bold mono">{recap.transactionCount}</div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Termasuk pemasukan dan transfer
                </small>
              </section>

              <section className="mf-panel !p-4 flex flex-col gap-2.5">
                <div
                  className="mf-row-icon !w-10 !h-10"
                  style={recap.topCategory ? { color: recap.topCategory.color } : undefined}
                >
                  <DynamicIcon name={recap.topCategory?.icon || 'tag'} className="w-4 h-4" />
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Kategori terbesar
                </small>
                <div className="text-xl sm:text-2xl font-bold truncate">
                  {recap.topCategory?.name || '—'}
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  {recap.topCategory
                    ? `${formatIDR(recap.topCategory.amount)} · ${recap.topCategory.percentage}%`
                    : 'Tidak ada pengeluaran'}
                </small>
              </section>

              <section className="mf-panel !p-4 flex flex-col gap-2.5">
                <div className="mf-row-icon !w-10 !h-10 positive">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Pemasukan
                </small>
                <div className="text-xl sm:text-2xl font-bold mono positive">
                  {formatIDR(recap.totalIncome, { compact: recap.totalIncome >= 1_000_000 })}
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Seluruh pemasukan tercatat
                </small>
              </section>

              <section className="mf-panel !p-4 flex flex-col gap-2.5">
                <div className="mf-row-icon !w-10 !h-10">
                  <ArrowUpRight className="w-4 h-4" />
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Arus kas bersih
                </small>
                <div
                  className={`text-xl sm:text-2xl font-bold mono ${
                    recap.netCashFlow >= 0 ? 'positive' : 'negative'
                  }`}
                >
                  {formatIDR(recap.netCashFlow, {
                    signed: true,
                    compact: Math.abs(recap.netCashFlow) >= 1_000_000,
                  })}
                </div>
                <small className="text-xs" style={{ color: 'var(--muted)' }}>
                  Pemasukan dikurangi pengeluaran
                </small>
              </section>
            </div>

            {/* Equivalent-Period Comparison */}
            <div
              className="rounded-[18px] p-4 border flex items-start gap-3 mb-4"
              style={{ backgroundColor: 'var(--surface2)', borderColor: 'var(--line)' }}
            >
              <Sparkles className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              <div>
                <h3 className="text-sm font-bold mb-1">Perbandingan pengeluaran</h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {recap.comparison.deltaPercent === null || recap.comparison.previousExpense === null
                    ? `Belum cukup data pengeluaran pembanding pada ${formatPeriodLabel(recap.comparison.previousPeriod)}.`
                    : recap.comparison.deltaPercent === 0
                      ? `Pengeluaran sama persis dengan periode pembanding (${formatIDR(recap.comparison.previousExpense)}).`
                      : `Pengeluaran ${recap.comparison.deltaPercent > 0 ? 'naik' : 'turun'} ${Math.abs(
                          recap.comparison.deltaPercent
                        )}% dibanding ${
                          recap.comparison.isEquivalentPartialComparison
                            ? `hari 1–${recap.comparison.comparedDays} di `
                            : ''
                        }${formatPeriodLabel(recap.comparison.previousPeriod)} (${formatIDR(
                          recap.comparison.previousExpense
                        )}).`}
                </p>
              </div>
            </div>

            {/* Largest Expense */}
            {recap.largestExpense && (
              <section className="mf-panel mb-4">
                <div className="mf-panel-head">
                  <h2>Transaksi pengeluaran terbesar</h2>
                </div>
                <TransactionRow
                  tx={recap.largestExpense}
                  onClick={() => navigate(`/transactions/edit/${recap.largestExpense!.id}`)}
                />
              </section>
            )}

            <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
              <small className="text-xs" style={{ color: 'var(--muted)' }}>
                Transfer internal dikecualikan dari total belanja.
              </small>
              <Button
                onClick={() =>
                  window.location.assign(
                    `/api/export/monthly-report?period=${encodeURIComponent(period)}`
                  )
                }
              >
                <Download className="w-4 h-4" /> Unduh rekap bulanan (CSV)
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
