import { formatDateTimeInTz, getDateRangeUtc, getPeriodUtcRange } from '@myfin/shared';
import type { DatabaseManager, SqlArgs } from '../database/connection.js';
import { CURRENT_SCHEMA_VERSION } from '../database/migrate.js';
import { AnalyticsService } from './analyticsService.js';
import { buildCsv } from '../utils/csv.js';
import { badRequest } from '../utils/errors.js';

export interface MyfinBackupSnapshot {
  format: 'myfin-backup';
  schemaVersion: number;
  exportedAt: string;
  tables: {
    users: Array<Record<string, unknown>>;
    wallets: Array<Record<string, unknown>>;
    wallet_adjustments: Array<Record<string, unknown>>;
    categories: Array<Record<string, unknown>>;
    transactions: Array<Record<string, unknown>>;
    budgets: Array<Record<string, unknown>>;
    merchant_rules: Array<Record<string, unknown>>;
    saving_goals?: Array<Record<string, unknown>>;
    saving_goal_entries?: Array<Record<string, unknown>>;
    scheduled_bills?: Array<Record<string, unknown>>;
    bill_payments?: Array<Record<string, unknown>>;
  };
}

export class DataService {
  private readonly analyticsService: AnalyticsService;

  constructor(private readonly db: DatabaseManager) {
    this.analyticsService = new AnalyticsService(db);
  }

  public async exportTransactionsCsv(
    userId: string,
    timezone: string,
    options?: { startDate?: string; endDate?: string; period?: string }
  ): Promise<string> {
    const clauses = ['t.user_id = ?'];
    const params: SqlArgs = [userId];

    if (options?.period && /^\d{4}-\d{2}$/.test(options.period)) {
      const { startIso, endIso } = getPeriodUtcRange(options.period, timezone);
      clauses.push('t.transaction_datetime >= ? AND t.transaction_datetime < ?');
      params.push(startIso, endIso);
    } else if (options?.startDate && options?.endDate) {
      const { startIso, endIso } = getDateRangeUtc(options.startDate, options.endDate, timezone);
      clauses.push('t.transaction_datetime >= ? AND t.transaction_datetime < ?');
      params.push(startIso, endIso);
    } else if (options?.startDate) {
      const { startIso } = getDateRangeUtc(options.startDate, options.startDate, timezone);
      clauses.push('t.transaction_datetime >= ?');
      params.push(startIso);
    } else if (options?.endDate) {
      const { endIso } = getDateRangeUtc(options.endDate, options.endDate, timezone);
      clauses.push('t.transaction_datetime < ?');
      params.push(endIso);
    }

    const rows = await this.db.query<{
      id: string;
      transaction_datetime: string;
      transaction_type: string;
      amount: number;
      merchant: string;
      category_name: string | null;
      wallet_name: string;
      destination_wallet_name: string | null;
      description: string | null;
      notes: string | null;
      input_source: string;
      receipt_reference: string | null;
    }>(
      `SELECT
         t.id,
         t.transaction_datetime,
         t.transaction_type,
         t.amount,
         t.merchant,
         c.name AS category_name,
         w.name AS wallet_name,
         dw.name AS destination_wallet_name,
         t.description,
         t.notes,
         t.input_source,
         t.receipt_reference
       FROM transactions t
       INNER JOIN wallets w ON w.id = t.wallet_id
       LEFT JOIN wallets dw ON dw.id = t.destination_wallet_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY t.transaction_datetime DESC`,
      params
    );

    const headers = [
      'ID',
      `DateTime (${timezone})`,
      'ISO Timestamp (UTC)',
      'Type',
      'Amount (IDR)',
      'Merchant',
      'Category',
      'Wallet',
      'Destination Wallet',
      'Description',
      'Notes',
      'Input Source',
      'Receipt Reference',
    ];

    const csvRows = rows.map((r) => [
      r.id,
      formatDateTimeInTz(r.transaction_datetime, timezone),
      r.transaction_datetime,
      r.transaction_type,
      Number(r.amount),
      r.merchant,
      r.category_name ?? (r.transaction_type === 'transfer' ? 'Transfer' : 'Uncategorized'),
      r.wallet_name,
      r.destination_wallet_name ?? '',
      r.description ?? '',
      r.notes ?? '',
      r.input_source,
      r.receipt_reference ?? '',
    ]);

    return buildCsv(headers, csvRows);
  }

  public async exportMonthlyReportCsv(
    userId: string,
    timezone: string,
    period: string
  ): Promise<string> {
    const [overview, breakdown, txCsv] = await Promise.all([
      this.analyticsService.getOverview(userId, timezone, { range: 'month', period }),
      this.analyticsService.getCategoryBreakdown(userId, timezone, { range: 'month', period }),
      this.exportTransactionsCsv(userId, timezone, { period }),
    ]);

    const summaryCsv = buildCsv(
      ['Section', 'Metric', 'Value'],
      [
        ['Summary', 'Period', overview.period],
        ['Summary', 'Total Income (IDR)', overview.totalIncome],
        ['Summary', 'Total Expense (IDR)', overview.totalExpense],
        ['Summary', 'Net Cash Flow (IDR)', overview.netCashFlow],
        ['Summary', 'Total Transfers (IDR)', overview.totalTransfers],
        ['Summary', 'Ending Total Balance (IDR)', overview.totalBalance],
        ...breakdown.categories.map((c) => [
          'Category Breakdown',
          c.categoryName,
          `${c.total} (${c.percentage}%)`,
        ]),
      ]
    );

    return `${summaryCsv}\r\n${txCsv.replace(/^\uFEFF/, '')}`;
  }

  /**
   * Produces a consistent, portable full database JSON snapshot compatible with both
   * local SQLite and remote Turso/libSQL (works cleanly on read-only Vercel Serverless).
   */
  public async createBackupSnapshot(): Promise<{ payload: string; filename: string }> {
    const [
      users,
      wallets,
      wallet_adjustments,
      categories,
      transactions,
      budgets,
      merchant_rules,
      saving_goals,
      saving_goal_entries,
      scheduled_bills,
      bill_payments,
    ] = await Promise.all([
      this.db.query('SELECT * FROM users'),
      this.db.query('SELECT * FROM wallets'),
      this.db.query('SELECT * FROM wallet_adjustments'),
      this.db.query('SELECT * FROM categories'),
      this.db.query('SELECT * FROM transactions'),
      this.db.query('SELECT * FROM budgets'),
      this.db.query('SELECT * FROM merchant_rules'),
      this.db.query('SELECT * FROM saving_goals'),
      this.db.query('SELECT * FROM saving_goal_entries'),
      this.db.query('SELECT * FROM scheduled_bills'),
      this.db.query('SELECT * FROM bill_payments'),
    ]);

    const snapshot: MyfinBackupSnapshot = {
      format: 'myfin-backup',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      tables: {
        users,
        wallets,
        wallet_adjustments,
        categories,
        transactions,
        budgets,
        merchant_rules,
        saving_goals,
        saving_goal_entries,
        scheduled_bills,
        bill_payments,
      },
    };

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    return {
      payload: JSON.stringify(snapshot, null, 2),
      filename: `myfin-backup-${stamp}.json`,
    };
  }

  /**
   * Validates snapshot structure and schema compatibility, atomically restores all tables
   * inside a single SQLite/libSQL write transaction (auto-rolling back on any error),
   * and clears all active sessions.
   */
  public async restoreFromBackupBuffer(
    buffer: Buffer
  ): Promise<{ restoredSchemaVersion: number }> {
    let parsed: MyfinBackupSnapshot;
    try {
      parsed = JSON.parse(buffer.toString('utf8')) as MyfinBackupSnapshot;
    } catch {
      throw badRequest('Invalid backup file. Please upload a valid MYFIN JSON backup file.');
    }

    if (
      !parsed ||
      parsed.format !== 'myfin-backup' ||
      typeof parsed.schemaVersion !== 'number' ||
      parsed.schemaVersion <= 0 ||
      parsed.schemaVersion > CURRENT_SCHEMA_VERSION
    ) {
      throw badRequest(
        `Incompatible backup format or schema version (supported: 1..${CURRENT_SCHEMA_VERSION}).`
      );
    }

    const t = parsed.tables;
    if (
      !t ||
      !Array.isArray(t.users) ||
      !Array.isArray(t.wallets) ||
      !Array.isArray(t.wallet_adjustments) ||
      !Array.isArray(t.categories) ||
      !Array.isArray(t.transactions) ||
      !Array.isArray(t.budgets) ||
      !Array.isArray(t.merchant_rules)
    ) {
      throw badRequest('Backup file is missing one or more required tables.');
    }

    if (t.users.length < 1) {
      throw badRequest('Backup file contains no user account and cannot be restored.');
    }

    await this.db.transaction(async (tx) => {
      // Clear tables in FK-safe reverse dependency order; sessions always cleared!
      await tx.execute('DELETE FROM sessions');
      await tx.execute('DELETE FROM bill_payments');
      await tx.execute('DELETE FROM scheduled_bills');
      await tx.execute('DELETE FROM saving_goal_entries');
      await tx.execute('DELETE FROM saving_goals');
      await tx.execute('DELETE FROM transactions');
      await tx.execute('DELETE FROM budgets');
      await tx.execute('DELETE FROM merchant_rules');
      await tx.execute('DELETE FROM wallet_adjustments');
      await tx.execute('DELETE FROM wallets');
      await tx.execute('DELETE FROM categories');
      await tx.execute('DELETE FROM users');

      for (const r of t.users) {
        await tx.execute(
          `INSERT INTO users (id, username, password_hash, default_wallet_id, currency, timezone, theme, retain_receipts, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.username),
            String(r.password_hash),
            (r.default_wallet_id as string | null) ?? null,
            String(r.currency || 'IDR'),
            String(r.timezone || 'Asia/Jakarta'),
            String(r.theme || 'dark'),
            Number(r.retain_receipts ?? 0),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.wallets) {
        await tx.execute(
          `INSERT INTO wallets (id, user_id, name, type, opening_balance, opening_balance_date, icon, color, is_archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.name),
            String(r.type),
            Number(r.opening_balance),
            String(r.opening_balance_date),
            String(r.icon),
            String(r.color),
            Number(r.is_archived ?? 0),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.categories) {
        await tx.execute(
          `INSERT INTO categories (id, user_id, name, transaction_type, icon, color, is_archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.name),
            String(r.transaction_type),
            String(r.icon),
            String(r.color),
            Number(r.is_archived ?? 0),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.wallet_adjustments) {
        await tx.execute(
          `INSERT INTO wallet_adjustments (id, user_id, wallet_id, previous_balance, new_balance, delta, reason, adjusted_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.wallet_id),
            Number(r.previous_balance),
            Number(r.new_balance),
            Number(r.delta),
            String(r.reason),
            String(r.adjusted_at),
            String(r.created_at),
          ]
        );
      }

      for (const r of t.transactions) {
        await tx.execute(
          `INSERT INTO transactions (
             id, user_id, wallet_id, destination_wallet_id, category_id,
             transaction_type, amount, merchant, description, notes,
             transaction_datetime, input_source, idempotency_key, receipt_reference,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.wallet_id),
            (r.destination_wallet_id as string | null) ?? null,
            (r.category_id as string | null) ?? null,
            String(r.transaction_type),
            Number(r.amount),
            String(r.merchant),
            (r.description as string | null) ?? null,
            (r.notes as string | null) ?? null,
            String(r.transaction_datetime),
            String(r.input_source || 'manual'),
            (r.idempotency_key as string | null) ?? null,
            (r.receipt_reference as string | null) ?? null,
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.budgets) {
        await tx.execute(
          `INSERT INTO budgets (id, user_id, category_id, period, amount, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            (r.category_id as string | null) ?? null,
            String(r.period),
            Number(r.amount),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.merchant_rules) {
        await tx.execute(
          `INSERT INTO merchant_rules (id, user_id, merchant_pattern, category_id, match_type, priority, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.merchant_pattern),
            String(r.category_id),
            String(r.match_type),
            Number(r.priority ?? 10),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.saving_goals ?? []) {
        await tx.execute(
          `INSERT INTO saving_goals (id, user_id, name, target_amount, saved_amount, target_date, icon, color, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.name),
            Number(r.target_amount),
            Number(r.saved_amount ?? 0),
            (r.target_date as string | null) ?? null,
            String(r.icon || 'target'),
            String(r.color || '#a9d9b6'),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.saving_goal_entries ?? []) {
        await tx.execute(
          `INSERT INTO saving_goal_entries (id, user_id, goal_id, delta, previous_amount, new_amount, note, recorded_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.goal_id),
            Number(r.delta),
            Number(r.previous_amount),
            Number(r.new_amount),
            (r.note as string | null) ?? null,
            String(r.recorded_at),
            String(r.created_at),
          ]
        );
      }

      for (const r of t.scheduled_bills ?? []) {
        await tx.execute(
          `INSERT INTO scheduled_bills (id, user_id, name, amount, due_date, frequency, wallet_id, category_id, icon, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.name),
            Number(r.amount),
            String(r.due_date),
            String(r.frequency),
            String(r.wallet_id),
            String(r.category_id),
            String(r.icon || 'bell'),
            String(r.created_at),
            String(r.updated_at),
          ]
        );
      }

      for (const r of t.bill_payments ?? []) {
        await tx.execute(
          `INSERT INTO bill_payments (id, user_id, bill_id, transaction_id, due_date, paid_date, amount, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(r.id),
            String(r.user_id),
            String(r.bill_id),
            String(r.transaction_id),
            String(r.due_date),
            String(r.paid_date),
            Number(r.amount),
            String(r.created_at),
          ]
        );
      }
    });

    return { restoredSchemaVersion: parsed.schemaVersion };
  }
}
