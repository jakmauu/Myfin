import crypto from 'node:crypto';
import type {
  BillFrequency,
  BillPaymentRecord,
  BillStatus,
  ScheduledBill,
  ScheduledBillsResponse,
  Transaction,
} from '@myfin/shared';
import { getDateKeyInTz, shiftDateKey, zonedDateTimeToUtcIso } from '@myfin/shared';
import type { DatabaseManager } from '../database/connection.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { TransactionService } from './transactionService.js';

interface BillJoinedRow {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  due_date: string;
  frequency: BillFrequency;
  wallet_id: string;
  wallet_name: string;
  category_id: string;
  category_name: string;
  icon: string;
  created_at: string;
  updated_at: string;
}

interface BillPaymentRow {
  id: string;
  bill_id: string;
  transaction_id: string;
  due_date: string;
  paid_date: string;
  amount: number;
  created_at: string;
}

/**
 * Advances a due date cleanly for recurring bills, clamping month-end days
 * (e.g. Jan 31 -> Feb 28/29 -> Mar 31 -> Apr 30).
 */
export function computeNextCycleDate(
  currentDue: string,
  frequency: BillFrequency,
  anchorDue: string = currentDue
): string | null {
  if (frequency === 'once') return null;
  if (frequency === 'weekly') {
    return shiftDateKey(currentDue, 7);
  }
  const [y, m] = currentDue.split('-').map(Number);
  const anchorDay = Number(anchorDue.split('-')[2]);
  const nextMonthDate = new Date(Date.UTC(y, m, 1)); // m is 1-based, so Date.UTC(y, m, 1) is 1st of next month
  const nextYear = nextMonthDate.getUTCFullYear();
  const nextMonthIdx = nextMonthDate.getUTCMonth(); // 0-based
  const maxDayInNextMonth = new Date(Date.UTC(nextYear, nextMonthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(anchorDay, maxDayInNextMonth);
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function computeBillNextDueDate(
  anchorDueDate: string,
  frequency: BillFrequency,
  payments: Array<{ dueDate: string }>
): string | null {
  if (payments.length === 0) return anchorDueDate;
  const sorted = [...payments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const latestPaidDue = sorted[sorted.length - 1].dueDate;
  return computeNextCycleDate(latestPaidDue, frequency, anchorDueDate);
}

function deriveBillStatus(nextDueDate: string | null, todayKey: string, soonCutoff: string): BillStatus {
  if (!nextDueDate) return 'paid';
  if (nextDueDate < todayKey) return 'overdue';
  if (nextDueDate === todayKey) return 'due_today';
  if (nextDueDate <= soonCutoff) return 'due_soon';
  return 'scheduled';
}

export class BillService {
  private readonly transactionService: TransactionService;

  constructor(private readonly db: DatabaseManager) {
    this.transactionService = new TransactionService(db);
  }

  private async validateWalletAndCategory(
    userId: string,
    walletId: string,
    categoryId: string
  ): Promise<void> {
    const wallet = await this.db.queryOne<{ id: string; is_archived: number }>(
      'SELECT id, is_archived FROM wallets WHERE id = ? AND user_id = ?',
      [walletId, userId]
    );
    if (!wallet) throw badRequest('Selected wallet does not exist.');
    if (Number(wallet.is_archived) === 1) {
      throw badRequest('Cannot assign an archived wallet to a scheduled bill.');
    }

    const cat = await this.db.queryOne<{ id: string; transaction_type: string; is_archived: number }>(
      'SELECT id, transaction_type, is_archived FROM categories WHERE id = ? AND user_id = ?',
      [categoryId, userId]
    );
    if (!cat) throw badRequest('Selected category does not exist.');
    if (cat.transaction_type !== 'expense') {
      throw badRequest('Scheduled bills must use an expense category.');
    }
    if (Number(cat.is_archived) === 1) {
      throw badRequest('Archived categories cannot be used for scheduled bills.');
    }
  }

  public async listBills(userId: string, timezone: string): Promise<ScheduledBillsResponse> {
    const todayKey = getDateKeyInTz(new Date(), timezone);
    const soonCutoff = shiftDateKey(todayKey, 7);

    const billRows = await this.db.query<BillJoinedRow>(
      `SELECT b.*, w.name AS wallet_name, c.name AS category_name
       FROM scheduled_bills b
       INNER JOIN wallets w ON w.id = b.wallet_id
       INNER JOIN categories c ON c.id = b.category_id
       WHERE b.user_id = ?
       ORDER BY b.due_date ASC, b.created_at ASC`,
      [userId]
    );

    // Only count payments whose linked expense transaction still exists
    const payRows = await this.db.query<BillPaymentRow>(
      `SELECT bp.*
       FROM bill_payments bp
       INNER JOIN transactions t ON t.id = bp.transaction_id AND t.transaction_type = 'expense'
       WHERE bp.user_id = ?
       ORDER BY bp.due_date DESC`,
      [userId]
    );

    const paymentsByBill = new Map<string, BillPaymentRecord[]>();
    for (const p of payRows) {
      const list = paymentsByBill.get(p.bill_id) ?? [];
      list.push({
        id: p.id,
        billId: p.bill_id,
        transactionId: p.transaction_id,
        dueDate: p.due_date,
        paidDate: p.paid_date,
        amount: Number(p.amount),
        createdAt: p.created_at,
      });
      paymentsByBill.set(p.bill_id, list);
    }

    const bills: ScheduledBill[] = billRows.map((row) => {
      const payments = paymentsByBill.get(row.id) ?? [];
      const nextDueDate = computeBillNextDueDate(row.due_date, row.frequency, payments);
      const status = deriveBillStatus(nextDueDate, todayKey, soonCutoff);
      return {
        id: row.id,
        name: row.name,
        amount: Number(row.amount),
        anchorDueDate: row.due_date,
        nextDueDate,
        frequency: row.frequency,
        walletId: row.wallet_id,
        walletName: row.wallet_name,
        categoryId: row.category_id,
        categoryName: row.category_name,
        icon: row.icon,
        status,
        payments,
        lastPaidDate: payments[0]?.paidDate ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });

    // Sort pending by nextDueDate ASC, paid last
    bills.sort((a, b) => {
      if (a.nextDueDate && b.nextDueDate) return a.nextDueDate.localeCompare(b.nextDueDate);
      if (a.nextDueDate) return -1;
      if (b.nextDueDate) return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    const dueSoon = bills.filter((b) => b.nextDueDate && b.nextDueDate <= soonCutoff);
    const dueWithin7DaysTotal = dueSoon.reduce((sum, b) => sum + b.amount, 0);
    const overdueCount = bills.filter((b) => b.status === 'overdue').length;

    return {
      bills,
      dueWithin7DaysTotal,
      dueWithin7DaysCount: dueSoon.length,
      overdueCount,
    };
  }

  public async getById(userId: string, billId: string, timezone: string): Promise<ScheduledBill> {
    const all = await this.listBills(userId, timezone);
    const found = all.bills.find((b) => b.id === billId);
    if (!found) throw notFound('Scheduled bill not found.');
    return found;
  }

  public async createBill(
    userId: string,
    input: {
      name: string;
      amount: number;
      dueDate: string;
      frequency: BillFrequency;
      walletId: string;
      categoryId: string;
      icon?: string;
    },
    timezone: string
  ): Promise<ScheduledBill> {
    const name = input.name.trim();
    if (!name) throw badRequest('Bill name is required.');
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw badRequest('Bill amount must be a positive integer rupiah value.');
    }

    await this.validateWalletAndCategory(userId, input.walletId, input.categoryId);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await this.db.execute(
      `INSERT INTO scheduled_bills (id, user_id, name, amount, due_date, frequency, wallet_id, category_id, icon, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        name,
        input.amount,
        input.dueDate,
        input.frequency,
        input.walletId,
        input.categoryId,
        input.icon || 'bell',
        now,
        now,
      ]
    );

    return this.getById(userId, id, timezone);
  }

  public async updateBill(
    userId: string,
    billId: string,
    input: {
      name?: string;
      amount?: number;
      dueDate?: string;
      frequency?: BillFrequency;
      walletId?: string;
      categoryId?: string;
      icon?: string;
    },
    timezone: string
  ): Promise<ScheduledBill> {
    const existing = await this.getById(userId, billId, timezone);

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw badRequest('Bill name cannot be empty.');

    const nextAmount = input.amount ?? existing.amount;
    if (!Number.isSafeInteger(nextAmount) || nextAmount <= 0) {
      throw badRequest('Bill amount must be a positive integer.');
    }

    const nextDue = input.dueDate ?? existing.anchorDueDate;
    const nextFreq = input.frequency ?? existing.frequency;

    if (
      existing.payments.length > 0 &&
      (nextDue !== existing.anchorDueDate || nextFreq !== existing.frequency)
    ) {
      throw badRequest(
        'Cannot change start date or frequency of a bill that already has recorded payments. Create a new schedule instead.'
      );
    }

    const nextWalletId = input.walletId ?? existing.walletId;
    const nextCatId = input.categoryId ?? existing.categoryId;
    await this.validateWalletAndCategory(userId, nextWalletId, nextCatId);

    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE scheduled_bills
       SET name = ?, amount = ?, due_date = ?, frequency = ?, wallet_id = ?, category_id = ?, icon = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextName,
        nextAmount,
        nextDue,
        nextFreq,
        nextWalletId,
        nextCatId,
        input.icon ?? existing.icon,
        now,
        billId,
        userId,
      ]
    );

    return this.getById(userId, billId, timezone);
  }

  /**
   * Atomically confirms payment for a specific due cycle:
   *  1. Validates cycle matches current nextDueDate and has not been paid yet
   *  2. Inserts exactly one expense transaction
   *  3. Inserts bill_payments record with UNIQUE(bill_id, due_date)
   *  4. Recurring schedule automatically advances on read
   */
  public async payBill(
    userId: string,
    billId: string,
    input: {
      dueDate: string;
      amount?: number;
      walletId?: string;
      paidDate?: string;
      idempotencyKey?: string;
    },
    timezone: string
  ): Promise<{ bill: ScheduledBill; transaction: Transaction }> {
    const existing = await this.getById(userId, billId, timezone);
    if (!existing.nextDueDate) {
      throw conflict('This bill has already been paid.');
    }
    if (existing.nextDueDate !== input.dueDate) {
      throw conflict(
        `This bill cycle (${input.dueDate}) has already been paid or changed. Current due date is ${existing.nextDueDate}.`
      );
    }

    const amount = input.amount ?? existing.amount;
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw badRequest('Payment amount must be a positive integer rupiah value.');
    }

    const walletId = input.walletId ?? existing.walletId;
    await this.validateWalletAndCategory(userId, walletId, existing.categoryId);

    const todayKey = getDateKeyInTz(new Date(), timezone);
    const paidDate = input.paidDate || todayKey;
    const txDatetime = zonedDateTimeToUtcIso(paidDate, '12:00', timezone);
    const now = new Date().toISOString();
    const txId = crypto.randomUUID();
    const paymentId = crypto.randomUUID();
    const idempotencyKey = input.idempotencyKey?.trim() || `bill:${billId}:${input.dueDate}`;

    await this.db.transaction(async (tx) => {
      // Check inside write transaction to eliminate race-condition double payments
      const dupPayment = await tx.queryOne<{ id: string }>(
        'SELECT id FROM bill_payments WHERE bill_id = ? AND due_date = ?',
        [billId, input.dueDate]
      );
      if (dupPayment) {
        throw conflict('Payment for this due cycle has already been recorded.');
      }

      await tx.execute(
        `INSERT INTO transactions (
           id, user_id, wallet_id, destination_wallet_id, category_id,
           transaction_type, amount, merchant, description, notes,
           transaction_datetime, input_source, idempotency_key, receipt_reference,
           created_at, updated_at
         ) VALUES (?, ?, ?, NULL, ?, 'expense', ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?)`,
        [
          txId,
          userId,
          walletId,
          existing.categoryId,
          amount,
          existing.name,
          `Pembayaran jadwal ${input.dueDate}`,
          `Tagihan rutin (${existing.frequency})`,
          txDatetime,
          idempotencyKey,
          `bill:${billId}:${input.dueDate}`,
          now,
          now,
        ]
      );

      await tx.execute(
        `INSERT INTO bill_payments (id, user_id, bill_id, transaction_id, due_date, paid_date, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [paymentId, userId, billId, txId, input.dueDate, paidDate, amount, now]
      );
    });

    const [updatedBill, createdTx] = await Promise.all([
      this.getById(userId, billId, timezone),
      this.transactionService.getById(userId, txId),
    ]);

    return { bill: updatedBill, transaction: createdTx };
  }

  public async deleteBill(userId: string, billId: string): Promise<void> {
    const res = await this.db.execute(
      'DELETE FROM scheduled_bills WHERE id = ? AND user_id = ?',
      [billId, userId]
    );
    if (res.rowsAffected === 0) throw notFound('Scheduled bill not found.');
  }
}
