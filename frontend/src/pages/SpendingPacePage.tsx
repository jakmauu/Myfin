import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, PieChart, Plus, Target, TrendingUp } from 'lucide-react';
import type { SpendingPaceResponse } from '@myfin/shared';
import {
  formatIDR,
  getNextPeriod,
  getPeriodInTz,
  getPreviousPeriod,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import {
  Button,
  EmptyState,
  InsightSubTabs,
  MonthControls,
  PageHeader,
} from '../components/ui';
import { RollingAmount } from '../components/RollingAmount';

export function SpendingPacePage() {
  const { user, dataVersion } = useAuth();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [period, setPeriod] = useState(currentPeriod);
  const [pace, setPace] = useState<SpendingPaceResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadPace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSpendingPace(period);
      setPace(res);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadPace();
  }, [loadPace, dataVersion]);

  function renderChart(p: SpendingPaceResponse) {
    if (!p.monthlyBudget) {
      return (
        <EmptyState
          icon={<PieChart className="w-5 h-5" />}
          title="Budget bulan ini belum diatur"
          description="Atur budget keseluruhan bulanan untuk membandingkan laju pengeluaran kumulatif dengan target linear."
          action={
            <Button size="sm" onClick={() => navigate('/budgets')}>
              <Plus className="w-4 h-4" /> Atur budget
            </Button>
          }
        />
      );
    }

    const x0 = 8;
    const x1 = 313;
    const y0 = 131;
    const y1 = 12;
    const maxVal = Math.max(p.monthlyBudget, p.actualExpense, 1);
    const px = (day: number) => x0 + ((x1 - x0) * day) / Math.max(1, p.daysInMonth);
    const py = (val: number) => y0 - ((y0 - y1) * val) / maxVal;

    const coords: Array<[number, number]> = [
      [x0, y0],
      ...p.points.map((pt): [number, number] => [px(pt.day), py(pt.cumulativeExpense)]),
    ];
    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c[0].toFixed(1)} ${c[1].toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    const aboveTarget = p.diffFromTarget > 0;
    const signCls = aboveTarget ? 'negative' : 'positive';

    return (
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              Budget tersisa
            </div>
            <div className={`mf-big-stat ${p.remainingBudget < 0 ? 'negative' : ''}`}>
              <RollingAmount value={p.remainingBudget} />
            </div>
            <small className="text-xs" style={{ color: 'var(--muted)' }}>
              {formatIDR(p.actualExpense)} dari {formatIDR(p.monthlyBudget)}
            </small>
          </div>
          <div
            className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold text-center max-w-[125px] leading-snug ${signCls}`}
            style={{ backgroundColor: 'var(--well)' }}
          >
            {aboveTarget ? 'Di atas target linear' : 'Di bawah target linear'}
          </div>
        </div>

        <svg
          className="w-full h-auto block max-h-[240px] mt-3.5 mb-1 overflow-visible"
          viewBox="0 0 320 155"
          role="img"
          aria-label={`Pengeluaran kumulatif ${formatIDR(p.actualExpense)} dibanding target linear ${formatIDR(p.linearTargetAtElapsed)}`}
        >
          <defs>
            <linearGradient id="paceAreaGrad" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--accent)" stopOpacity="0.2" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <line
              key={v}
              x1={x0}
              y1={py(v * maxVal)}
              x2={x1}
              y2={py(v * maxVal)}
              stroke="var(--line)"
              strokeWidth="0.8"
            />
          ))}

          <path d={`${linePath} L ${last[0]} ${y0} L ${x0} ${y0} Z`} fill="url(#paceAreaGrad)" />

          {/* Linear monthly spending target */}
          <line
            x1={x0}
            y1={y0}
            x2={x1}
            y2={py(p.monthlyBudget)}
            stroke="var(--soft)"
            strokeDasharray="4 4"
            strokeWidth="1.5"
          />

          {/* Actual cumulative spending curve */}
          <path
            d={linePath}
            stroke="var(--accent)"
            strokeWidth="2.8"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <line
            x1={last[0]}
            x2={last[0]}
            y1={last[1]}
            y2={y0}
            stroke="var(--accent)"
            opacity="0.45"
            strokeDasharray="3 3"
          />
          <circle
            cx={last[0]}
            cy={last[1]}
            r="4.3"
            fill="var(--accent)"
            stroke="var(--surface)"
            strokeWidth="1.5"
          />

          <text x={x0} y="146" fill="var(--muted)" fontSize="9">
            1
          </text>
          <text x={x1} y="146" fill="var(--muted)" fontSize="9" textAnchor="end">
            {p.daysInMonth}
          </text>
        </svg>

        <div className="flex gap-4 flex-wrap text-[11px] my-2.5" style={{ color: 'var(--muted)' }}>
          <span className="flex items-center gap-1.5">
            <i className="w-3.5 h-[3px] rounded bg-[var(--accent)] inline-block" /> Aktual
          </span>
          <span className="flex items-center gap-1.5">
            <i
              className="w-3.5 h-0 inline-block"
              style={{ borderTop: '1.5px dashed var(--soft)' }}
            />{' '}
            Target linear
          </span>
        </div>

        <div
          className="grid grid-cols-3 gap-2 pt-3 border-t"
          style={{ borderColor: 'var(--line)' }}
        >
          <div>
            <small className="block text-[11px] mb-0.5" style={{ color: 'var(--muted)' }}>
              Waktu berlalu
            </small>
            <strong className="mono text-base">{p.percentTimeElapsed}%</strong>
          </div>
          <div>
            <small className="block text-[11px] mb-0.5" style={{ color: 'var(--muted)' }}>
              Budget terpakai
            </small>
            <strong className="mono text-base">{p.percentBudgetUsed}%</strong>
          </div>
          <div>
            <small className="block text-[11px] mb-0.5" style={{ color: 'var(--muted)' }}>
              Selisih target
            </small>
            <strong className={`mono text-base ${signCls}`}>
              {formatIDR(Math.abs(p.diffFromTarget), {
                compact: Math.abs(p.diffFromTarget) >= 1_000_000,
              })}
            </strong>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Spending pace"
        subtitle="Bandingkan pengeluaran kumulatif dan target linear sepanjang bulan"
      />
      <InsightSubTabs />

      <div className="mf-analytics-grid page-enter">
        <section className="mf-panel">
          <MonthControls
            period={period}
            maxPeriod={currentPeriod}
            onPrev={() => setPeriod((p) => getPreviousPeriod(p))}
            onNext={() => period < currentPeriod && setPeriod((p) => getNextPeriod(p))}
          />

          {loading || !pace ? <div className="skeleton-block h-64 w-full" /> : renderChart(pace)}
        </section>

        <section className="mf-panel flex flex-col justify-between gap-4">
          <div>
            <div className="mf-panel-head">
              <h2>Ringkasan bulan</h2>
            </div>

            {loading || !pace ? (
              <div className="skeleton-block h-44 w-full" />
            ) : (
              <div className="flex flex-col gap-2.5">
                <div
                  className="p-3.5 rounded-[13px] flex items-center gap-3"
                  style={{ backgroundColor: 'var(--well)' }}
                >
                  <div className="mf-row-icon !w-9 !h-9">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                      Hari yang sudah berjalan
                    </small>
                    <strong className="text-sm mono">
                      {pace.elapsedDays} / {pace.daysInMonth} hari
                    </strong>
                  </div>
                </div>

                <div
                  className="p-3.5 rounded-[13px] flex items-center gap-3"
                  style={{ backgroundColor: 'var(--well)' }}
                >
                  <div className="mf-row-icon !w-9 !h-9">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div>
                    <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                      Rata-rata pengeluaran harian tercatat
                    </small>
                    <strong className="text-sm mono">{formatIDR(pace.averageDailyExpense)}</strong>
                  </div>
                </div>

                <div
                  className="p-3.5 rounded-[13px] flex items-center gap-3"
                  style={{ backgroundColor: 'var(--well)' }}
                >
                  <div className="mf-row-icon !w-9 !h-9">
                    <Target className="w-4 h-4" />
                  </div>
                  <div>
                    <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                      Budget rata-rata per hari
                    </small>
                    <strong className="text-sm mono">
                      {pace.monthlyBudget > 0 ? formatIDR(pace.dailyBudgetAllowance) : '—'}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
            Target linear adalah acuan visual sederhana, bukan prediksi. Tagihan rutin di awal atau
            tengah bulan dapat membuat kurva melonjak sementara.
          </p>
        </section>
      </div>
    </div>
  );
}
