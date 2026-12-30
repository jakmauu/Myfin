import React, { useCallback, useEffect, useState } from 'react';
import { GitBranch, Info } from 'lucide-react';
import type { MoneyFlowResponse } from '@myfin/shared';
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
  EmptyState,
  InsightSubTabs,
  MonthControls,
  PageHeader,
} from '../components/ui';

function ribbonPath(xs: number, ys: number, xe: number, ye: number, hh: number): string {
  const dx = (xe - xs) * 0.52;
  return `M${xs} ${ys} C${xs + dx} ${ys} ${xe - dx} ${ye} ${xe} ${ye} L${xe} ${ye + hh} C${xe - dx} ${ye + hh} ${xs + dx} ${ys + hh} ${xs} ${ys + hh} Z`;
}

export function MoneyFlowPage() {
  const { user, dataVersion } = useAuth();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [period, setPeriod] = useState(currentPeriod);
  const [flow, setFlow] = useState<MoneyFlowResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadFlow = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMoneyFlow(period);
      setFlow(res);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadFlow();
  }, [loadFlow, dataVersion]);

  function renderSankey(f: MoneyFlowResponse) {
    if (!f.totalFlow || f.allocations.length === 0) {
      return (
        <EmptyState
          icon={<GitBranch className="w-5 h-5" />}
          title="Belum ada arus kas di periode ini"
          description="Catat pemasukan atau pengeluaran pada bulan ini untuk melihat diagram aliran dana."
        />
      );
    }

    const startY = 25;
    const barH = 192;
    const gap = 8;
    const sc = (barH - gap * Math.max(0, f.allocations.length - 1)) / f.totalFlow;
    const totalH = f.totalFlow * sc;
    const midY = startY + (barH - totalH) / 2;
    const leftX = 68;
    const midX = 152;
    const rightX = 240;

    const leftSources = [
      { name: 'Pemasukan', value: f.totalIncome, color: '#b9edc8' },
      { name: 'Selisih dana', value: f.deficit, color: '#e8c688' },
    ].filter((x) => x.value > 0);

    let lOff = 0;
    let midLeftOff = 0;
    const leftItems = leftSources.map((src, idx) => {
      const hh = src.value * sc;
      const y = midY + lOff + idx * 10;
      const targetMidY = midY + midLeftOff;
      lOff += hh;
      midLeftOff += hh;
      return { ...src, hh, y, targetMidY };
    });

    let midRightOff = 0;
    let rOff = 0;
    let lastLabelY = 0;
    const rightItems = f.allocations.map((alloc, idx) => {
      const hh = alloc.amount * sc;
      const y = startY + rOff + idx * gap;
      const srcMidY = midY + midRightOff;
      const labelY = Math.max(y + hh / 2 + 3, lastLabelY + 12);
      lastLabelY = labelY;
      midRightOff += hh;
      rOff += hh;
      return { ...alloc, hh, y, srcMidY, labelY };
    });

    return (
      <svg
        className="block w-full h-auto max-w-[550px] mx-auto my-2"
        viewBox="0 0 350 255"
        role="img"
        aria-label={`Diagram Money Flow ${formatPeriodLabel(f.period)}`}
      >
        {/* Left ribbons */}
        {leftItems.map((item) => (
          <path
            key={`lpath-${item.name}`}
            d={ribbonPath(leftX + 7, item.y, midX, item.targetMidY, item.hh)}
            fill={item.color}
            opacity="0.48"
          />
        ))}

        {/* Right ribbons */}
        {rightItems.map((item) => (
          <path
            key={`rpath-${item.name}`}
            d={ribbonPath(midX + 7, item.srcMidY, rightX, item.y, item.hh)}
            fill={item.color}
            opacity="0.48"
          />
        ))}

        {/* Left nodes & labels */}
        {leftItems.map((item) => (
          <g key={`lnode-${item.name}`}>
            <rect
              x={leftX}
              y={item.y}
              width="7"
              height={Math.max(1, item.hh)}
              fill={item.color}
              rx="2"
            />
            <text
              x="62"
              y={item.y + item.hh / 2 - 3}
              textAnchor="end"
              fill="var(--muted)"
              fontSize="9"
            >
              {item.name}
            </text>
            <text
              x="62"
              y={item.y + item.hh / 2 + 9}
              textAnchor="end"
              fill="var(--text)"
              fontSize="10"
              fontWeight="650"
            >
              {formatIDR(item.value, { compact: item.value >= 1_000_000 })}
            </text>
          </g>
        ))}

        {/* Center spine */}
        <rect x={midX} y={midY} width="7" height={Math.max(2, totalH)} rx="2" fill="var(--accent)" />
        <text x={midX + 3} y={midY - 9} textAnchor="middle" fontSize="10" fill="var(--accent)">
          Arus kas
        </text>

        {/* Right nodes & labels */}
        {rightItems.map((item) => {
          const shortName = item.name.length > 17 ? `${item.name.slice(0, 15)}…` : item.name;
          return (
            <g key={`rnode-${item.name}`}>
              <rect
                x={rightX}
                y={item.y}
                width="7"
                height={Math.max(1, item.hh)}
                fill={item.color}
                rx="2"
              />
              <text x="252" y={item.labelY} fill="var(--text)" fontSize="9">
                {shortName}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  return (
    <div>
      <PageHeader title="Money flow" subtitle="Lihat ke mana uang mengalir selama bulan terpilih" />
      <InsightSubTabs />

      <div className="page-enter">
        <div className="mf-metric-row">
          <div className="mf-metric">
            <small>Pemasukan</small>
            <strong className="positive mono">
              {formatIDR(flow?.totalIncome ?? 0, { compact: (flow?.totalIncome ?? 0) >= 1_000_000 })}
            </strong>
          </div>
          <div className="mf-metric">
            <small>Pengeluaran</small>
            <strong className="negative mono">
              {formatIDR(flow?.totalExpense ?? 0, { compact: (flow?.totalExpense ?? 0) >= 1_000_000 })}
            </strong>
          </div>
          <div className="mf-metric">
            <small>Arus kas bersih</small>
            <strong className={`mono ${(flow?.netCashFlow ?? 0) >= 0 ? 'positive' : 'negative'}`}>
              {formatIDR(flow?.netCashFlow ?? 0, {
                signed: true,
                compact: Math.abs(flow?.netCashFlow ?? 0) >= 1_000_000,
              })}
            </strong>
          </div>
        </div>

        <div className="mf-analytics-grid">
          <section className="mf-panel">
            <MonthControls
              period={period}
              maxPeriod={currentPeriod}
              onPrev={() => setPeriod((p) => getPreviousPeriod(p))}
              onNext={() => period < currentPeriod && setPeriod((p) => getNextPeriod(p))}
            />

            {loading || !flow ? <div className="skeleton-block h-64 w-full" /> : renderSankey(flow)}

            <p className="text-xs leading-relaxed mt-3" style={{ color: 'var(--muted)' }}>
              {flow && flow.deficit > 0
                ? `Selisih dana ${formatIDR(flow.deficit)} menunjukkan pengeluaran melebihi pemasukan tercatat di bulan ini; diagram bukan atribusi rekening.`
                : 'Surplus adalah pemasukan dikurangi pengeluaran, bukan total saldo dompet.'}{' '}
              Transfer internal antar-dompet dikecualikan.
            </p>
          </section>

          <section className="mf-panel flex flex-col justify-between gap-4">
            <div>
              <div className="mf-panel-head">
                <h2>Ke mana uang pergi?</h2>
              </div>

              {loading || !flow ? (
                <div className="skeleton-block h-44 w-full" />
              ) : flow.allocations.length === 0 ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--muted)' }}>
                  Belum ada data alokasi untuk periode ini.
                </p>
              ) : (
                <div className="border-t" style={{ borderColor: 'var(--line)' }}>
                  {flow.allocations.map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center gap-2.5 py-2.5 border-b last:border-b-0 text-sm"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="flex-1 min-w-0 truncate">{item.name}</span>
                      <span className="text-xs" style={{ color: 'var(--muted)' }}>
                        {item.percentage}%
                      </span>
                      <strong className="mono text-[13px] shrink-0">
                        {formatIDR(item.amount)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              className="p-3 rounded-xl border text-xs flex items-start gap-2.5"
              style={{
                backgroundColor: 'var(--well)',
                borderColor: 'var(--line)',
                color: 'var(--muted)',
              }}
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              <span>
                Nilai di diagram berasal dari seluruh transaksi tercatat pada{' '}
                <strong style={{ color: 'var(--text)' }}>{formatPeriodLabel(period)}</strong>.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
