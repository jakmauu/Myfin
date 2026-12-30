import type {
  AnalyticsOverview,
  CategoryBreakdownItem,
  DailyActivityPoint,
  MoneyFlowAllocation,
  MoneyFlowResponse,
  MonthlyRecapResponse,
  SpendingCalendarDay,
  SpendingCalendarResponse,
  SpendingPacePoint,
  SpendingPaceResponse,
  Transaction,
  TrendPoint,
  WalletAnalyticsItem,
} from '@myfin/shared';
import {
  getDateKeyInTz,
  getDateRangeUtc,
  getPeriodInTz,
  getPeriodUtcRange,
  getPreviousPeriod,
  getZonedParts,
  shiftDateKey,
} from '@myfin/shared';
import type { DatabaseManager } from '../database/connection.js';
import { computeBudgetStatus } from './budgetService.js';
import { WalletService } from './walletService.js';

export interface AnalyticsRangeParams {
  range?: 'week' | 'month' | 'year' | 'custom';
  period?: string;
  startDate?: string;
  endDate?: string;
  granularity?: 'daily' | 'weekly' | 'monthly';
}

interface ResolvedRange {
  period: string;
  startDate: string;
  endDate: string;
  startIso: string;
  endIso: string;
  prevStartIso: string;
  prevEndIso: string;
  isPartialMonth: boolean;
}

export class AnalyticsService {
  private readonly walletService: WalletService;

  constructor(private readonly db: DatabaseManager) {
    this.walletService = new WalletService(db);
  }

  private resolveRange(params: AnalyticsRangeParams, timezone: string): ResolvedRange {
    const now = new Date();
    const todayKey = getDateKeyInTz(now, timezone);
    const currentPeriod = getPeriodInTz(now, timezone);
    const range = params.range ?? 'month';

    if (range === 'week') {
      const startDate = shiftDateKey(todayKey, -6);
      const endDate = todayKey;
      const { startIso, endIso } = getDateRangeUtc(startDate, endDate, timezone);
      const prevStart = shiftDateKey(startDate, -7);
      const prevEnd = shiftDateKey(startDate, -1);
      const { startIso: prevStartIso, endIso: prevEndIso } = getDateRangeUtc(prevStart, prevEnd, timezone);
      return {
        period: currentPeriod,
        startDate,
        endDate,
        startIso,
        endIso,
        prevStartIso,
        prevEndIso,
        isPartialMonth: false,
      };
    }

    if (range === 'year') {
      const year = params.period?.slice(0, 4) || todayKey.slice(0, 4);
      const startDate = `${year}-01-01`;
      const endDate = `${year}-12-31`;
      const { startIso, endIso } = getDateRangeUtc(startDate, endDate, timezone);
      const prevYear = String(Number(year) - 1);
      const { startIso: prevStartIso, endIso: prevEndIso } = getDateRangeUtc(
        `${prevYear}-01-01`,
        `${prevYear}-12-31`,
        timezone
      );
      return {
        period: `${year}`,
        startDate,
        endDate,
        startIso,
        endIso,
        prevStartIso,
        prevEndIso,
        isPartialMonth: year === todayKey.slice(0, 4),
      };
    }

    if (range === 'custom' && params.startDate && params.endDate) {
      const startDate = params.startDate <= params.endDate ? params.startDate : params.endDate;
      const endDate = params.startDate <= params.endDate ? params.endDate : params.startDate;
      const { startIso, endIso } = getDateRangeUtc(startDate, endDate, timezone);

      const startMs = Date.parse(`${startDate}T00:00:00Z`);
      const endMs = Date.parse(`${endDate}T00:00:00Z`);
      const spanDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
      const prevEnd = shiftDateKey(startDate, -1);
      const prevStart = shiftDateKey(prevEnd, -(spanDays - 1));
      const { startIso: prevStartIso, endIso: prevEndIso } = getDateRangeUtc(prevStart, prevEnd, timezone);

      return {
        period: startDate.slice(0, 7),
        startDate,
        endDate,
        startIso,
        endIso,
        prevStartIso,
        prevEndIso,
        isPartialMonth: false,
      };
    }

    const period =
      params.period && /^\d{4}-\d{2}$/.test(params.period) ? params.period : currentPeriod;
    const [y, m] = period.split('-').map(Number);
    const lastDayNum = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startDate = `${period}-01`;
    const endDate = `${period}-${String(lastDayNum).padStart(2, '0')}`;
    const { startIso, endIso } = getPeriodUtcRange(period, timezone);

    const prevPeriod = getPreviousPeriod(period);
    const { startIso: prevStartIso, endIso: prevEndIso } = getPeriodUtcRange(prevPeriod, timezone);

    const isPartialMonth = period === currentPeriod && Number(todayKey.slice(8, 10)) < lastDayNum;

    return {
      period,
      startDate,
      endDate,
      startIso,
      endIso,
      prevStartIso,
      prevEndIso,
      isPartialMonth,
    };
  }

  public async getOverview(
    userId: string,
    timezone: string,
    params: AnalyticsRangeParams
  ): Promise<AnalyticsOverview> {
    const resolved = this.resolveRange(params, timezone);
    const wallets = await this.walletService.listWallets(userId, true);
    const totalBalance = wallets.reduce((acc, w) => acc + w.currentBalance, 0);

    const totals = await this.db.query<{
      transaction_type: 'income' | 'expense' | 'transfer';
      total: number;
      cnt: number;
    }>(
      `SELECT transaction_type, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
       FROM transactions
       WHERE user_id = ? AND transaction_datetime >= ? AND transaction_datetime < ?
       GROUP BY transaction_type`,
      [userId, resolved.startIso, resolved.endIso]
    );

    let totalIncome = 0;
    let totalExpense = 0;
    let totalTransfers = 0;
    let transactionCount = 0;
    let expenseCount = 0;

    for (const row of totals) {
      const cnt = Number(row.cnt);
      const tot = Number(row.total);
      transactionCount += cnt;
      if (row.transaction_type === 'income') totalIncome = tot;
      else if (row.transaction_type === 'expense') {
        totalExpense = tot;
        expenseCount = cnt;
      } else if (row.transaction_type === 'transfer') {
        totalTransfers = tot;
      }
    }

    const expenseRows = await this.db.query<{
      id: string;
      amount: number;
      merchant: string;
      transaction_datetime: string;
      category_id: string | null;
      category_name: string | null;
    }>(
      `SELECT t.id, t.amount, t.merchant, t.transaction_datetime, t.category_id, c.name AS category_name
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ?
         AND t.transaction_type = 'expense'
         AND t.transaction_datetime >= ?
         AND t.transaction_datetime < ?
       ORDER BY t.transaction_datetime ASC`,
      [userId, resolved.startIso, resolved.endIso]
    );

    const catTotals = new Map<string, number>();
    const dayTotals = new Map<string, number>();
    const merchantStats = new Map<string, { display: string; count: number; totalAmount: number }>();
    let largestExpense: AnalyticsOverview['largestExpense'] = null;

    for (const row of expenseRows) {
      const amt = Number(row.amount);
      const catName = row.category_name || 'Uncategorized';
      catTotals.set(catName, (catTotals.get(catName) ?? 0) + amt);

      const dateKey = getDateKeyInTz(row.transaction_datetime, timezone);
      dayTotals.set(dateKey, (dayTotals.get(dateKey) ?? 0) + amt);

      const mKey = row.merchant.trim().toLowerCase();
      const existingM = merchantStats.get(mKey);
      if (existingM) {
        existingM.count += 1;
        existingM.totalAmount += amt;
      } else {
        merchantStats.set(mKey, {
          display: row.merchant,
          count: 1,
          totalAmount: amt,
        });
      }

      if (!largestExpense || amt > largestExpense.amount) {
        largestExpense = {
          id: row.id,
          merchant: row.merchant,
          amount: amt,
          date: dateKey,
        };
      }
    }

    let largestCategory: AnalyticsOverview['largestCategory'] = null;
    if (totalExpense > 0 && catTotals.size > 0) {
      let bestName = '';
      let bestAmt = -1;
      for (const [name, amt] of catTotals.entries()) {
        if (amt > bestAmt) {
          bestName = name;
          bestAmt = amt;
        }
      }
      largestCategory = {
        name: bestName,
        amount: bestAmt,
        percentage: Math.round((bestAmt / totalExpense) * 100),
      };
    }

    let highestSpendingDay: AnalyticsOverview['highestSpendingDay'] = null;
    for (const [date, amount] of dayTotals.entries()) {
      if (!highestSpendingDay || amount > highestSpendingDay.amount) {
        highestSpendingDay = { date, amount };
      }
    }

    const recordedDaysCount = dayTotals.size;
    const averageDailySpending =
      recordedDaysCount > 0 ? Math.round(totalExpense / recordedDaysCount) : null;

    let mostFrequentMerchant: AnalyticsOverview['mostFrequentMerchant'] = null;
    for (const stat of merchantStats.values()) {
      if (
        !mostFrequentMerchant ||
        stat.count > mostFrequentMerchant.count ||
        (stat.count === mostFrequentMerchant.count && stat.totalAmount > mostFrequentMerchant.totalAmount)
      ) {
        mostFrequentMerchant = {
          merchant: stat.display,
          count: stat.count,
          totalAmount: stat.totalAmount,
        };
      }
    }

    const prevRow = await this.db.queryOne<{ total: number; cnt: number }>(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
       FROM transactions
       WHERE user_id = ?
         AND transaction_type = 'expense'
         AND transaction_datetime >= ?
         AND transaction_datetime < ?`,
      [userId, resolved.prevStartIso, resolved.prevEndIso]
    );

    const previousPeriodExpense = Number(prevRow?.cnt ?? 0) > 0 ? Number(prevRow?.total ?? 0) : null;
    const expenseChangePercent =
      previousPeriodExpense !== null && previousPeriodExpense > 0
        ? Math.round(((totalExpense - previousPeriodExpense) / previousPeriodExpense) * 100)
        : null;

    let budgetUtilization: AnalyticsOverview['budgetUtilization'] = null;
    if (/^\d{4}-\d{2}$/.test(resolved.period)) {
      const budgetRow = await this.db.queryOne<{ amount: number }>(
        'SELECT amount FROM budgets WHERE user_id = ? AND period = ? AND category_id IS NULL',
        [userId, resolved.period]
      );

      if (budgetRow && Number(budgetRow.amount) > 0) {
        const bAmt = Number(budgetRow.amount);
        const { startIso: mStart, endIso: mEnd } = getPeriodUtcRange(resolved.period, timezone);
        const mSpentRow = await this.db.queryOne<{ total: number }>(
          `SELECT COALESCE(SUM(amount), 0) AS total
           FROM transactions
           WHERE user_id = ? AND transaction_type = 'expense'
             AND transaction_datetime >= ? AND transaction_datetime < ?`,
          [userId, mStart, mEnd]
        );
        const mSpent = Number(mSpentRow?.total ?? 0);
        budgetUtilization = {
          budgetAmount: bAmt,
          spentAmount: mSpent,
          utilizationPercent: Math.round((mSpent / bAmt) * 100),
          status: computeBudgetStatus(mSpent, bAmt),
        };
      }
    }

    const todayKey = getDateKeyInTz(new Date(), timezone);
    const start7 = shiftDateKey(todayKey, -6);
    const { startIso: s7Iso, endIso: e7Iso } = getDateRangeUtc(start7, todayKey, timezone);
    const last7Rows = await this.db.query<{
      transaction_type: 'income' | 'expense';
      amount: number;
      transaction_datetime: string;
    }>(
      `SELECT transaction_type, amount, transaction_datetime
       FROM transactions
       WHERE user_id = ?
         AND transaction_type IN ('income', 'expense')
         AND transaction_datetime >= ?
         AND transaction_datetime < ?`,
      [userId, s7Iso, e7Iso]
    );

    const bucket7 = new Map<string, { expense: number; income: number }>();
    for (let i = 0; i < 7; i++) {
      bucket7.set(shiftDateKey(start7, i), { expense: 0, income: 0 });
    }
    for (const r of last7Rows) {
      const k = getDateKeyInTz(r.transaction_datetime, timezone);
      const b = bucket7.get(k);
      if (b) {
        if (r.transaction_type === 'expense') b.expense += Number(r.amount);
        else b.income += Number(r.amount);
      }
    }

    const last7Days: DailyActivityPoint[] = Array.from(bucket7.entries()).map(([date, vals]) => {
      const [y, m, d] = date.split('-').map(Number);
      const label = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
      return {
        date,
        label,
        expense: vals.expense,
        income: vals.income,
      };
    });

    return {
      period: resolved.period,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      isPartialMonth: resolved.isPartialMonth,
      totalBalance,
      totalIncome,
      totalExpense,
      totalTransfers,
      netCashFlow: totalIncome - totalExpense,
      transactionCount,
      expenseCount,
      largestCategory,
      highestSpendingDay,
      averageDailySpending,
      recordedDaysCount,
      largestExpense,
      mostFrequentMerchant,
      previousPeriodExpense,
      expenseChangePercent,
      budgetUtilization,
      last7Days,
    };
  }

  public async getCategoryBreakdown(
    userId: string,
    timezone: string,
    params: AnalyticsRangeParams
  ): Promise<{ totalExpense: number; categories: CategoryBreakdownItem[] }> {
    const resolved = this.resolveRange(params, timezone);

    const rows = await this.db.query<{
      category_id: string | null;
      category_name: string;
      category_icon: string;
      category_color: string;
      total: number;
      tx_count: number;
    }>(
      `SELECT
         t.category_id,
         COALESCE(c.name, 'Uncategorized') AS category_name,
         COALESCE(c.icon, 'circle-dot') AS category_icon,
         COALESCE(c.color, '#6C8476') AS category_color,
         COALESCE(SUM(t.amount), 0) AS total,
         COUNT(*) AS tx_count
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ?
         AND t.transaction_type = 'expense'
         AND t.transaction_datetime >= ?
         AND t.transaction_datetime < ?
       GROUP BY t.category_id
       ORDER BY total DESC`,
      [userId, resolved.startIso, resolved.endIso]
    );

    const totalExpense = rows.reduce((sum, r) => sum + Number(r.total), 0);
    const categories: CategoryBreakdownItem[] = rows.map((r) => {
      const tot = Number(r.total);
      return {
        categoryId: r.category_id,
        categoryName: r.category_name,
        categoryIcon: r.category_icon,
        categoryColor: r.category_color,
        total: tot,
        percentage: totalExpense > 0 ? Math.round((tot / totalExpense) * 100) : 0,
        transactionCount: Number(r.tx_count),
      };
    });

    return { totalExpense, categories };
  }

  public async getTrends(
    userId: string,
    timezone: string,
    params: AnalyticsRangeParams
  ): Promise<{ granularity: 'daily' | 'weekly' | 'monthly'; points: TrendPoint[] }> {
    const granularity =
      params.granularity ??
      (params.range === 'year' ? 'monthly' : params.range === 'week' ? 'daily' : 'daily');

    if (granularity === 'monthly') {
      const nowPeriod = getPeriodInTz(new Date(), timezone);
      const periods: string[] = [];
      if (params.range === 'year') {
        const year = params.period?.slice(0, 4) || nowPeriod.slice(0, 4);
        for (let m = 1; m <= 12; m++) {
          periods.push(`${year}-${String(m).padStart(2, '0')}`);
        }
      } else {
        let p = params.period && /^\d{4}-\d{2}$/.test(params.period) ? params.period : nowPeriod;
        for (let i = 0; i < 6; i++) {
          periods.unshift(p);
          p = getPreviousPeriod(p);
        }
      }

      const firstRange = getPeriodUtcRange(periods[0], timezone);
      const lastRange = getPeriodUtcRange(periods[periods.length - 1], timezone);

      const rows = await this.db.query<{
        transaction_type: 'income' | 'expense';
        amount: number;
        transaction_datetime: string;
      }>(
        `SELECT transaction_type, amount, transaction_datetime
         FROM transactions
         WHERE user_id = ?
           AND transaction_type IN ('income', 'expense')
           AND transaction_datetime >= ?
           AND transaction_datetime < ?`,
        [userId, firstRange.startIso, lastRange.endIso]
      );

      const map = new Map<string, { income: number; expense: number }>();
      for (const p of periods) map.set(p, { income: 0, expense: 0 });
      for (const r of rows) {
        const p = getPeriodInTz(r.transaction_datetime, timezone);
        const bucket = map.get(p);
        if (bucket) {
          if (r.transaction_type === 'income') bucket.income += Number(r.amount);
          else bucket.expense += Number(r.amount);
        }
      }

      const points: TrendPoint[] = periods.map((p) => {
        const [y, m] = p.split('-').map(Number);
        const label = new Intl.DateTimeFormat('en-US', {
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(Date.UTC(y, m - 1, 15)));
        const vals = map.get(p)!;
        return {
          bucket: p,
          label,
          income: vals.income,
          expense: vals.expense,
          net: vals.income - vals.expense,
        };
      });

      return { granularity, points };
    }

    const resolved = this.resolveRange(params, timezone);
    const rows = await this.db.query<{
      transaction_type: 'income' | 'expense';
      amount: number;
      transaction_datetime: string;
    }>(
      `SELECT transaction_type, amount, transaction_datetime
       FROM transactions
       WHERE user_id = ?
         AND transaction_type IN ('income', 'expense')
         AND transaction_datetime >= ?
         AND transaction_datetime < ?`,
      [userId, resolved.startIso, resolved.endIso]
    );

    if (granularity === 'weekly') {
      const weeks = new Map<string, { label: string; income: number; expense: number }>();
      let cursor = resolved.startDate;
      let weekIdx = 1;
      while (cursor <= resolved.endDate) {
        const weekKey = `W${weekIdx}`;
        weeks.set(weekKey, { label: `Wk ${weekIdx}`, income: 0, expense: 0 });
        cursor = shiftDateKey(cursor, 7);
        weekIdx++;
      }

      const startMs = Date.parse(`${resolved.startDate}T00:00:00Z`);
      for (const r of rows) {
        const dKey = getDateKeyInTz(r.transaction_datetime, timezone);
        const diffDays = Math.max(
          0,
          Math.floor((Date.parse(`${dKey}T00:00:00Z`) - startMs) / 86_400_000)
        );
        const wKey = `W${Math.floor(diffDays / 7) + 1}`;
        const bucket = weeks.get(wKey);
        if (bucket) {
          if (r.transaction_type === 'income') bucket.income += Number(r.amount);
          else bucket.expense += Number(r.amount);
        }
      }

      const points: TrendPoint[] = Array.from(weeks.entries()).map(([bucket, v]) => ({
        bucket,
        label: v.label,
        income: v.income,
        expense: v.expense,
        net: v.income - v.expense,
      }));
      return { granularity, points };
    }

    const dayMap = new Map<string, { income: number; expense: number }>();
    let cursor = resolved.startDate;
    let guard = 0;
    while (cursor <= resolved.endDate && guard < 400) {
      dayMap.set(cursor, { income: 0, expense: 0 });
      cursor = shiftDateKey(cursor, 1);
      guard++;
    }

    for (const r of rows) {
      const dKey = getDateKeyInTz(r.transaction_datetime, timezone);
      const bucket = dayMap.get(dKey);
      if (bucket) {
        if (r.transaction_type === 'income') bucket.income += Number(r.amount);
        else bucket.expense += Number(r.amount);
      }
    }

    const points: TrendPoint[] = Array.from(dayMap.entries()).map(([date, vals]) => {
      const p = getZonedParts(`${date}T12:00:00Z`, 'UTC');
      return {
        bucket: date,
        label: `${p.day}`,
        income: vals.income,
        expense: vals.expense,
        net: vals.income - vals.expense,
      };
    });

    return { granularity, points };
  }

  public async getWalletAnalytics(
    userId: string,
    timezone: string,
    params: AnalyticsRangeParams
  ): Promise<WalletAnalyticsItem[]> {
    const resolved = this.resolveRange(params, timezone);
    const wallets = await this.walletService.listWallets(userId, true);

    const rows = await this.db.query<{
      wallet_id: string;
      destination_wallet_id: string | null;
      transaction_type: 'income' | 'expense' | 'transfer';
      amount: number;
    }>(
      `SELECT wallet_id, destination_wallet_id, transaction_type, amount
       FROM transactions
       WHERE user_id = ? AND transaction_datetime >= ? AND transaction_datetime < ?`,
      [userId, resolved.startIso, resolved.endIso]
    );

    const stats = new Map<
      string,
      { expense: number; income: number; transfersIn: number; transfersOut: number; count: number }
    >();
    for (const w of wallets) {
      stats.set(w.id, { expense: 0, income: 0, transfersIn: 0, transfersOut: 0, count: 0 });
    }

    for (const r of rows) {
      const amt = Number(r.amount);
      const src = stats.get(r.wallet_id);
      if (src) {
        src.count += 1;
        if (r.transaction_type === 'expense') src.expense += amt;
        else if (r.transaction_type === 'income') src.income += amt;
        else if (r.transaction_type === 'transfer') src.transfersOut += amt;
      }
      if (r.transaction_type === 'transfer' && r.destination_wallet_id) {
        const dst = stats.get(r.destination_wallet_id);
        if (dst) {
          dst.transfersIn += amt;
          dst.count += 1;
        }
      }
    }

    return wallets
      .map((w) => {
        const s = stats.get(w.id)!;
        return {
          walletId: w.id,
          walletName: w.name,
          walletType: w.type,
          color: w.color,
          icon: w.icon,
          currentBalance: w.currentBalance,
          expense: s.expense,
          income: s.income,
          transfersIn: s.transfersIn,
          transfersOut: s.transfersOut,
          transactionCount: s.count,
        };
      })
      .sort((a, b) => b.expense - a.expense || b.currentBalance - a.currentBalance);
  }

  public async getSpendingCalendar(
    userId: string,
    timezone: string,
    periodInput?: string
  ): Promise<SpendingCalendarResponse> {
    const now = new Date();
    const todayKey = getDateKeyInTz(now, timezone);
    const currentPeriod = getPeriodInTz(now, timezone);
    const period =
      periodInput && /^\d{4}-\d{2}$/.test(periodInput) ? periodInput : currentPeriod;

    const [y, m] = period.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const { startIso, endIso } = getPeriodUtcRange(period, timezone);

    const rows = await this.db.query<{
      transaction_type: 'income' | 'expense' | 'transfer';
      amount: number;
      transaction_datetime: string;
    }>(
      `SELECT transaction_type, amount, transaction_datetime
       FROM transactions
       WHERE user_id = ? AND transaction_datetime >= ? AND transaction_datetime < ?`,
      [userId, startIso, endIso]
    );

    const byDate = new Map<
      string,
      { expense: number; income: number; transfer: number; count: number }
    >();
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${period}-${String(d).padStart(2, '0')}`;
      byDate.set(dateKey, { expense: 0, income: 0, transfer: 0, count: 0 });
    }

    for (const r of rows) {
      const dk = getDateKeyInTz(r.transaction_datetime, timezone);
      const bucket = byDate.get(dk);
      if (!bucket) continue;
      const amt = Number(r.amount);
      bucket.count += 1;
      if (r.transaction_type === 'expense') bucket.expense += amt;
      else if (r.transaction_type === 'income') bucket.income += amt;
      else bucket.transfer += amt;
    }

    let maxDailyExpense = 0;
    let totalExpense = 0;
    let activeSpendingDays = 0;
    let highestDay: { date: string; amount: number } | null = null;

    for (const [date, b] of byDate.entries()) {
      if (date > todayKey) continue;
      totalExpense += b.expense;
      if (b.expense > 0) activeSpendingDays += 1;
      if (b.expense > maxDailyExpense) {
        maxDailyExpense = b.expense;
        highestDay = { date, amount: b.expense };
      }
    }

    const denom = Math.max(1, maxDailyExpense);
    const days: SpendingCalendarDay[] = Array.from(byDate.entries()).map(([date, b], idx) => {
      const isFuture = date > todayKey;
      const level: 0 | 1 | 2 | 3 | 4 =
        isFuture || b.expense === 0
          ? 0
          : (Math.min(4, Math.ceil((b.expense / denom) * 4)) as 1 | 2 | 3 | 4);
      return {
        day: idx + 1,
        date,
        expense: b.expense,
        income: b.income,
        transfer: b.transfer,
        transactionCount: b.count,
        level,
        isToday: date === todayKey,
        isFuture,
      };
    });

    return {
      period,
      scaleMode: 'relative',
      days,
      totalExpense,
      activeSpendingDays,
      highestDay,
      maxDailyExpense,
    };
  }

  public async getSpendingPace(
    userId: string,
    timezone: string,
    periodInput?: string
  ): Promise<SpendingPaceResponse> {
    const now = new Date();
    const todayKey = getDateKeyInTz(now, timezone);
    const currentPeriod = getPeriodInTz(now, timezone);
    const period =
      periodInput && /^\d{4}-\d{2}$/.test(periodInput) ? periodInput : currentPeriod;

    const [y, m] = period.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const isCurrentMonth = period === currentPeriod;
    const elapsedDays = isCurrentMonth
      ? Math.min(daysInMonth, Number(todayKey.slice(8, 10)))
      : period > currentPeriod
        ? 0
        : daysInMonth;

    const budgetRow = await this.db.queryOne<{ amount: number }>(
      'SELECT amount FROM budgets WHERE user_id = ? AND period = ? AND category_id IS NULL',
      [userId, period]
    );
    const monthlyBudget = Number(budgetRow?.amount ?? 0);

    const { startIso, endIso } = getPeriodUtcRange(period, timezone);
    const rows = await this.db.query<{ amount: number; transaction_datetime: string }>(
      `SELECT amount, transaction_datetime
       FROM transactions
       WHERE user_id = ? AND transaction_type = 'expense'
         AND transaction_datetime >= ? AND transaction_datetime < ?`,
      [userId, startIso, endIso]
    );

    const dailyMap = new Map<number, number>();
    for (const r of rows) {
      const dk = getDateKeyInTz(r.transaction_datetime, timezone);
      if (dk > todayKey) continue;
      const dayNum = Number(dk.slice(8, 10));
      dailyMap.set(dayNum, (dailyMap.get(dayNum) ?? 0) + Number(r.amount));
    }

    const points: SpendingPacePoint[] = [];
    let cumulative = 0;
    for (let d = 1; d <= elapsedDays; d++) {
      cumulative += dailyMap.get(d) ?? 0;
      points.push({
        day: d,
        date: `${period}-${String(d).padStart(2, '0')}`,
        cumulativeExpense: cumulative,
        linearTarget: monthlyBudget > 0 ? Math.round((monthlyBudget * d) / daysInMonth) : 0,
      });
    }

    const actualExpense = cumulative;
    const linearTargetAtElapsed =
      monthlyBudget > 0 && elapsedDays > 0
        ? Math.round((monthlyBudget * elapsedDays) / daysInMonth)
        : 0;
    const remainingBudget = monthlyBudget - actualExpense;
    const diffFromTarget = actualExpense - linearTargetAtElapsed;
    const percentTimeElapsed = daysInMonth > 0 ? Math.round((elapsedDays / daysInMonth) * 100) : 0;
    const percentBudgetUsed =
      monthlyBudget > 0 ? Math.round((actualExpense / monthlyBudget) * 100) : 0;
    const averageDailyExpense = elapsedDays > 0 ? Math.round(actualExpense / elapsedDays) : 0;
    const dailyBudgetAllowance =
      monthlyBudget > 0 && daysInMonth > 0 ? Math.round(monthlyBudget / daysInMonth) : 0;

    return {
      period,
      isCurrentMonth,
      daysInMonth,
      elapsedDays,
      monthlyBudget,
      actualExpense,
      remainingBudget,
      linearTargetAtElapsed,
      diffFromTarget,
      percentTimeElapsed,
      percentBudgetUsed,
      averageDailyExpense,
      dailyBudgetAllowance,
      points,
    };
  }

  public async getMoneyFlow(
    userId: string,
    timezone: string,
    periodInput?: string
  ): Promise<MoneyFlowResponse> {
    const now = new Date();
    const currentPeriod = getPeriodInTz(now, timezone);
    const period =
      periodInput && /^\d{4}-\d{2}$/.test(periodInput) ? periodInput : currentPeriod;

    const { startIso, endIso } = getPeriodUtcRange(period, timezone);

    const totals = await this.db.query<{
      transaction_type: 'income' | 'expense';
      total: number;
    }>(
      `SELECT transaction_type, COALESCE(SUM(amount), 0) AS total
       FROM transactions
       WHERE user_id = ?
         AND transaction_type IN ('income', 'expense')
         AND transaction_datetime >= ? AND transaction_datetime < ?
       GROUP BY transaction_type`,
      [userId, startIso, endIso]
    );

    let totalIncome = 0;
    let totalExpense = 0;
    for (const r of totals) {
      if (r.transaction_type === 'income') totalIncome = Number(r.total);
      else totalExpense = Number(r.total);
    }

    const breakdown = await this.getCategoryBreakdown(userId, timezone, { range: 'month', period });
    const totalFlow = Math.max(totalIncome, totalExpense);
    const surplus = Math.max(0, totalIncome - totalExpense);
    const deficit = Math.max(0, totalExpense - totalIncome);

    const topCats = breakdown.categories.slice(0, 4);
    const restAmount = breakdown.categories.slice(4).reduce((sum, c) => sum + c.total, 0);

    const allocations: MoneyFlowAllocation[] = topCats.map((c) => ({
      categoryId: c.categoryId,
      name: c.categoryName,
      amount: c.total,
      color: c.categoryColor || '#a9d9b6',
      percentage: totalFlow > 0 ? Math.round((c.total / totalFlow) * 100) : 0,
      kind: 'expense',
    }));

    if (restAmount > 0) {
      allocations.push({
        categoryId: null,
        name: 'Kategori lain',
        amount: restAmount,
        color: '#b9b5af',
        percentage: totalFlow > 0 ? Math.round((restAmount / totalFlow) * 100) : 0,
        kind: 'expense',
      });
    }

    if (surplus > 0) {
      allocations.push({
        categoryId: null,
        name: 'Surplus',
        amount: surplus,
        color: '#a5e9b5',
        percentage: totalFlow > 0 ? Math.round((surplus / totalFlow) * 100) : 0,
        kind: 'surplus',
      });
    }

    return {
      period,
      totalIncome,
      totalExpense,
      netCashFlow: totalIncome - totalExpense,
      surplus,
      deficit,
      totalFlow,
      allocations,
    };
  }

  public async getMonthlyRecap(
    userId: string,
    timezone: string,
    periodInput?: string
  ): Promise<MonthlyRecapResponse> {
    const now = new Date();
    const todayKey = getDateKeyInTz(now, timezone);
    const currentPeriod = getPeriodInTz(now, timezone);
    const period =
      periodInput && /^\d{4}-\d{2}$/.test(periodInput) ? periodInput : currentPeriod;

    const [y, m] = period.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const isCurrentMonth = period === currentPeriod;
    const elapsedDays = isCurrentMonth
      ? Math.min(daysInMonth, Number(todayKey.slice(8, 10)))
      : daysInMonth;
    const isPartialMonth = isCurrentMonth && elapsedDays < daysInMonth;

    const endDate = `${period}-${String(elapsedDays).padStart(2, '0')}`;
    const { startIso, endIso } = getDateRangeUtc(`${period}-01`, endDate, timezone);

    const rows = await this.db.query<{
      id: string;
      wallet_id: string;
      wallet_name: string;
      destination_wallet_id: string | null;
      destination_wallet_name: string | null;
      category_id: string | null;
      category_name: string | null;
      category_icon: string | null;
      category_color: string | null;
      transaction_type: 'income' | 'expense' | 'transfer';
      amount: number;
      merchant: string;
      description: string | null;
      notes: string | null;
      transaction_datetime: string;
      input_source: 'manual' | 'receipt_scan' | 'screenshot_scan' | 'csv_import';
      idempotency_key: string | null;
      receipt_reference: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT t.*, w.name AS wallet_name, dw.name AS destination_wallet_name,
              c.name AS category_name, c.icon AS category_icon, c.color AS category_color
       FROM transactions t
       INNER JOIN wallets w ON w.id = t.wallet_id
       LEFT JOIN wallets dw ON dw.id = t.destination_wallet_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.transaction_datetime >= ? AND t.transaction_datetime < ?`,
      [userId, startIso, endIso]
    );

    let totalIncome = 0;
    let totalExpense = 0;
    const activeDaySet = new Set<string>();
    const catAgg = new Map<
      string,
      { categoryId: string | null; name: string; icon: string; color: string; amount: number }
    >();
    let largestRow: (typeof rows)[number] | null = null;

    for (const r of rows) {
      const amt = Number(r.amount);
      if (r.transaction_type === 'income') {
        totalIncome += amt;
      } else if (r.transaction_type === 'expense') {
        totalExpense += amt;
        activeDaySet.add(getDateKeyInTz(r.transaction_datetime, timezone));

        const key = r.category_id || '__uncat__';
        const cur = catAgg.get(key);
        if (cur) cur.amount += amt;
        else {
          catAgg.set(key, {
            categoryId: r.category_id,
            name: r.category_name || 'Lainnya',
            icon: r.category_icon || 'category',
            color: r.category_color || '#a9d9b6',
            amount: amt,
          });
        }

        if (!largestRow || amt > Number(largestRow.amount)) {
          largestRow = r;
        }
      }
    }

    let topCategory: MonthlyRecapResponse['topCategory'] = null;
    for (const item of catAgg.values()) {
      if (!topCategory || item.amount > topCategory.amount) {
        topCategory = {
          ...item,
          percentage: totalExpense > 0 ? Math.round((item.amount / totalExpense) * 100) : 0,
        };
      }
    }

    const largestExpense: Transaction | null = largestRow
      ? {
          id: largestRow.id,
          walletId: largestRow.wallet_id,
          walletName: largestRow.wallet_name,
          destinationWalletId: largestRow.destination_wallet_id,
          destinationWalletName: largestRow.destination_wallet_name,
          categoryId: largestRow.category_id,
          categoryName: largestRow.category_name,
          categoryIcon: largestRow.category_icon,
          categoryColor: largestRow.category_color,
          transactionType: largestRow.transaction_type,
          amount: Number(largestRow.amount),
          merchant: largestRow.merchant,
          description: largestRow.description,
          notes: largestRow.notes,
          transactionDatetime: largestRow.transaction_datetime,
          inputSource: largestRow.input_source,
          idempotencyKey: largestRow.idempotency_key,
          receiptReference: largestRow.receipt_reference,
          createdAt: largestRow.created_at,
          updatedAt: largestRow.updated_at,
        }
      : null;

    // Equivalent elapsed portion comparison for partial current month
    const previousPeriod = getPreviousPeriod(period);
    const [py, pm] = previousPeriod.split('-').map(Number);
    const prevDaysInMonth = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    const comparedDays = isPartialMonth ? Math.min(elapsedDays, prevDaysInMonth) : prevDaysInMonth;
    const prevRange = getDateRangeUtc(
      `${previousPeriod}-01`,
      `${previousPeriod}-${String(comparedDays).padStart(2, '0')}`,
      timezone
    );

    const prevRow = await this.db.queryOne<{ total: number; cnt: number }>(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
       FROM transactions
       WHERE user_id = ? AND transaction_type = 'expense'
         AND transaction_datetime >= ? AND transaction_datetime < ?`,
      [userId, prevRange.startIso, prevRange.endIso]
    );

    const previousExpense = Number(prevRow?.cnt ?? 0) > 0 ? Number(prevRow?.total ?? 0) : null;
    const deltaPercent =
      previousExpense !== null && previousExpense > 0
        ? Math.round(((totalExpense - previousExpense) / previousExpense) * 1000) / 10
        : null;

    return {
      period,
      isPartialMonth,
      elapsedDays,
      daysInMonth,
      totalIncome,
      totalExpense,
      netCashFlow: totalIncome - totalExpense,
      transactionCount: rows.length,
      activeExpenseDays: activeDaySet.size,
      topCategory,
      largestExpense,
      comparison: {
        previousPeriod,
        previousExpense,
        deltaPercent,
        isEquivalentPartialComparison: isPartialMonth,
        comparedDays,
      },
    };
  }
}
