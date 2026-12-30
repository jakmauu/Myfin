import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar as CalendarIcon, Plus } from 'lucide-react';
import type { SpendingCalendarResponse, Transaction } from '@myfin/shared';
import {
  formatIDR,
  getDateKeyInTz,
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
import { TransactionRow } from '../components/TransactionRow';

function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

export function SpendingCalendarPage() {
  const { user, dataVersion } = useAuth();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);
  const todayKey = getDateKeyInTz(new Date(), tz);

  const [period, setPeriod] = useState(currentPeriod);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [calendar, setCalendar] = useState<SpendingCalendarResponse | null>(null);
  const [dayTxs, setDayTxs] = useState<Transaction[]>([]);
  const [loadingCal, setLoadingCal] = useState(true);
  const [loadingDay, setLoadingDay] = useState(true);

  const loadCalendar = useCallback(async () => {
    setLoadingCal(true);
    try {
      const res = await api.getSpendingCalendar(period);
      setCalendar(res);
    } finally {
      setLoadingCal(false);
    }
  }, [period]);

  const loadDayTransactions = useCallback(async () => {
    setLoadingDay(true);
    try {
      const res = await api.listTransactions({
        startDate: selectedDate,
        endDate: selectedDate,
        sort: 'newest',
        limit: 100,
      });
      setDayTxs(res.items);
    } finally {
      setLoadingDay(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar, dataVersion]);

  useEffect(() => {
    void loadDayTransactions();
  }, [loadDayTransactions, dataVersion]);

  function handlePrevMonth() {
    const prev = getPreviousPeriod(period);
    setPeriod(prev);
    setSelectedDate(`${prev}-01`);
  }

  function handleNextMonth() {
    if (period >= currentPeriod) return;
    const next = getNextPeriod(period);
    setPeriod(next);
    setSelectedDate(next === currentPeriod ? todayKey : `${next}-01`);
  }

  // Monday = 0 ... Sunday = 6
  const [y, m] = period.split('-').map(Number);
  const firstWeekdayMon0 = (new Date(Date.UTC(y, m - 1, 1, 12, 0, 0)).getUTCDay() + 6) % 7;

  const selectedDayMeta = calendar?.days.find((d) => d.date === selectedDate);
  const dayExpense = selectedDayMeta?.expense ?? dayTxs.filter((t) => t.transactionType === 'expense').reduce((s, t) => s + t.amount, 0);
  const dayIncome = selectedDayMeta?.income ?? dayTxs.filter((t) => t.transactionType === 'income').reduce((s, t) => s + t.amount, 0);
  const dayTransfer = selectedDayMeta?.transfer ?? dayTxs.filter((t) => t.transactionType === 'transfer').reduce((s, t) => s + t.amount, 0);

  return (
    <div>
      <PageHeader title="Spending calendar" subtitle="Pahami intensitas pengeluaran harian" />
      <InsightSubTabs />

      <div className="mf-analytics-grid page-enter">
        {/* Calendar Heatmap Panel */}
        <section className="mf-panel">
          <MonthControls
            period={period}
            maxPeriod={currentPeriod}
            onPrev={handlePrevMonth}
            onNext={handleNextMonth}
          />

          {loadingCal || !calendar ? (
            <div className="skeleton-block h-64 w-full" />
          ) : (
            <>
              <div className="mf-calendar-grid">
                {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((wd) => (
                  <div key={wd} className="weekday">
                    {wd}
                  </div>
                ))}

                {Array.from({ length: firstWeekdayMon0 }).map((_, i) => (
                  <div key={`pad-${i}`} aria-hidden="true" />
                ))}

                {calendar.days.map((d) => {
                  const isSel = d.date === selectedDate;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      disabled={d.isFuture}
                      onClick={() => setSelectedDate(d.date)}
                      aria-label={`${formatReadableDate(d.date)}, pengeluaran ${formatIDR(d.expense)}`}
                      aria-pressed={isSel}
                      className={`mf-day-cell heat-${d.level} ${isSel ? 'selected' : ''} ${
                        d.isToday ? 'today' : ''
                      } ${d.isFuture ? 'future' : ''}`}
                    >
                      {d.day}
                    </button>
                  );
                })}
              </div>

              <div className="mf-heat-legend">
                <span>Rendah</span>
                {[0, 1, 2, 3, 4].map((lvl) => (
                  <i key={lvl} className={`heat-${lvl}`} />
                ))}
                <span>Tinggi</span>
              </div>

              <p className="text-xs leading-relaxed mt-2" style={{ color: 'var(--muted)' }}>
                Skala warna relatif terhadap hari pengeluaran tertinggi bulan ini (
                {calendar.maxDailyExpense > 0 ? formatIDR(calendar.maxDailyExpense) : 'belum ada pengeluaran'}
                ). Hari tanpa catatan tidak selalu berarti nol pengeluaran.
              </p>

              <div className="mf-metric-row !mb-0 mt-3">
                <div className="mf-metric !p-3">
                  <small>Total bulan</small>
                  <strong className="mono !text-[15px]">
                    {formatIDR(calendar.totalExpense, { compact: calendar.totalExpense >= 1_000_000 })}
                  </strong>
                </div>
                <div className="mf-metric !p-3">
                  <small>Hari belanja</small>
                  <strong className="mono !text-[15px]">{calendar.activeSpendingDays}</strong>
                </div>
                <div className="mf-metric !p-3">
                  <small>Hari tertinggi</small>
                  <strong className="mono !text-[15px]">
                    {calendar.highestDay
                      ? formatIDR(calendar.highestDay.amount, {
                          compact: calendar.highestDay.amount >= 1_000_000,
                        })
                      : 'Rp0'}
                  </strong>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Selected Date Detail Panel */}
        <section className="mf-panel">
          <div className="mf-panel-head">
            <div>
              <h2>{formatReadableDate(selectedDate)}</h2>
              <small>{dayTxs.length} transaksi tercatat</small>
            </div>
            <button
              type="button"
              onClick={() => navigate('/transactions/new', { state: { date: selectedDate } })}
              aria-label="Catat transaksi pada tanggal ini"
              title="Catat transaksi pada tanggal ini"
              className="mf-icon-btn"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <div className="mf-metric-row !mb-3">
            <div className="mf-metric !p-3">
              <small>Keluar</small>
              <strong className="negative mono !text-[15px]">
                {formatIDR(dayExpense, { compact: dayExpense >= 1_000_000 })}
              </strong>
            </div>
            <div className="mf-metric !p-3">
              <small>Masuk</small>
              <strong className="positive mono !text-[15px]">
                {formatIDR(dayIncome, { compact: dayIncome >= 1_000_000 })}
              </strong>
            </div>
            <div className="mf-metric !p-3">
              <small>Transfer</small>
              <strong className="mono !text-[15px]">
                {formatIDR(dayTransfer, { compact: dayTransfer >= 1_000_000 })}
              </strong>
            </div>
          </div>

          {loadingDay ? (
            <div className="flex flex-col gap-2">
              <div className="skeleton-block h-14 w-full" />
              <div className="skeleton-block h-14 w-full" />
            </div>
          ) : dayTxs.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="w-5 h-5" />}
              title="Belum ada transaksi"
              description="Belum ada transaksi tercatat pada tanggal ini."
              action={
                <Button
                  size="sm"
                  onClick={() => navigate('/transactions/new', { state: { date: selectedDate } })}
                >
                  <Plus className="w-4 h-4" /> Catat transaksi
                </Button>
              }
            />
          ) : (
            <div>
              {dayTxs.map((tx) => (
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
