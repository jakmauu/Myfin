import crypto from 'node:crypto';
import type { Wallet, WalletAdjustment, WalletDetail, WalletType } from '@myfin/shared';
import type { DatabaseManager } from '../database/connection.js';
import { badRequest, notFound } from '../utils/errors.js';

interface WalletWithBalanceRow {
  id: string;
  user_id: string;
  name: string;
  type: WalletType;
  opening_balance: number;
  opening_balance_date: string;
  icon: string;
  color: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
  total_income: number;
  total_expense: number;
  total_transfers_in: number;
  total_transfers_out: number;
  total_adjustments: number;
  tx_count: number;
}

interface AdjustmentRow {
  id: string;
  wallet_id: string;
  previous_balance: number;
  new_balance: number;
  delta: number;
  reason: string;
  adjusted_at: string;
  created_at: string;
}

const WALLET_BALANCE_SQL = `
  SELECT
    w.*,
    COALESCE((
      SELECT SUM(t.amount) FROM transactions t
      WHERE t.user_id = w.user_id AND t.wallet_id = w.id AND t.transaction_type = 'income'
    ), 0) AS total_income,
    COALESCE((
      SELECT SUM(t.amount) FROM transactions t
      WHERE t.user_id = w.user_id AND t.wallet_id = w.id AND t.transaction_type = 'expense'
    ), 0) AS total_expense,
    COALESCE((
      SELECT SUM(t.amount) FROM transactions t
      WHERE t.user_id = w.user_id AND t.destination_wallet_id = w.id AND t.transaction_type = 'transfer'
    ), 0) AS total_transfers_in,
    COALESCE((
      SELECT SUM(t.amount) FROM transactions t
      WHERE t.user_id = w.user_id AND t.wallet_id = w.id AND t.transaction_type = 'transfer'
    ), 0) AS total_transfers_out,
    COALESCE((
      SELECT SUM(a.delta) FROM wallet_adjustments a
      WHERE a.user_id = w.user_id AND a.wallet_id = w.id
    ), 0) AS total_adjustments,
    (
      SELECT COUNT(*) FROM transactions t
      WHERE t.user_id = w.user_id AND (t.wallet_id = w.id OR t.destination_wallet_id = w.id)
    ) AS tx_count
  FROM wallets w
`;

function computeCurrentBalance(row: WalletWithBalanceRow): number {
  return (
    Number(row.opening_balance) +
    Number(row.total_income) -
    Number(row.total_expense) +
    Number(row.total_transfers_in) -
    Number(row.total_transfers_out) +
    Number(row.total_adjustments)
  );
}

function mapWallet(row: WalletWithBalanceRow): Wallet {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    openingBalance: Number(row.opening_balance),
    openingBalanceDate: row.opening_balance_date,
    currentBalance: computeCurrentBalance(row),
    icon: row.icon,
    color: row.color,
    isArchived: Number(row.is_archived) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAdjustment(row: AdjustmentRow): WalletAdjustment {
  return {
    id: row.id,
    walletId: row.wallet_id,
    previousBalance: Number(row.previous_balance),
    newBalance: Number(row.new_balance),
    delta: Number(row.delta),
    reason: row.reason,
    adjustedAt: row.adjusted_at,
    createdAt: row.created_at,
  };
}

export class WalletService {
  constructor(private readonly db: DatabaseManager) {}

  public async listWallets(userId: string, includeArchived = false): Promise<Wallet[]> {
    const sql = includeArchived
      ? `${WALLET_BALANCE_SQL} WHERE w.user_id = ? ORDER BY w.is_archived ASC, w.created_at ASC`
      : `${WALLET_BALANCE_SQL} WHERE w.user_id = ? AND w.is_archived = 0 ORDER BY w.created_at ASC`;

    const rows = await this.db.query<WalletWithBalanceRow>(sql, [userId]);
    return rows.map(mapWallet);
  }

  public async getWalletDetail(userId: string, walletId: string): Promise<WalletDetail> {
    const row = await this.db.queryOne<WalletWithBalanceRow>(
      `${WALLET_BALANCE_SQL} WHERE w.user_id = ? AND w.id = ?`,
      [userId, walletId]
    );

    if (!row) {
      throw notFound('Wallet not found.');
    }

    const adjRows = await this.db.query<AdjustmentRow>(
      `SELECT id, wallet_id, previous_balance, new_balance, delta, reason, adjusted_at, created_at
       FROM wallet_adjustments
       WHERE user_id = ? AND wallet_id = ?
       ORDER BY adjusted_at DESC, created_at DESC`,
      [userId, walletId]
    );

    return {
      ...mapWallet(row),
      totalIncome: Number(row.total_income),
      totalExpense: Number(row.total_expense),
      totalTransfersIn: Number(row.total_transfers_in),
      totalTransfersOut: Number(row.total_transfers_out),
      transactionCount: Number(row.tx_count),
      adjustments: adjRows.map(mapAdjustment),
    };
  }

  public async createWallet(
    userId: string,
    input: {
      name: string;
      type: WalletType;
      openingBalance: number;
      openingBalanceDate?: string;
      icon?: string;
      color?: string;
    }
  ): Promise<Wallet> {
    const name = input.name.trim();
    if (!name) throw badRequest('Wallet name is required.');
    if (!Number.isSafeInteger(input.openingBalance)) {
      throw badRequest('Opening balance must be an integer rupiah amount.');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const openingDate = input.openingBalanceDate || now.slice(0, 10);

    await this.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO wallets (id, user_id, name, type, opening_balance, opening_balance_date, icon, color, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          id,
          userId,
          name,
          input.type,
          input.openingBalance,
          openingDate,
          input.icon || 'wallet',
          input.color || '#58836A',
          now,
          now,
        ]
      );

      const userRow = await tx.queryOne<{ default_wallet_id: string | null }>(
        'SELECT default_wallet_id FROM users WHERE id = ?',
        [userId]
      );

      if (userRow && !userRow.default_wallet_id) {
        await tx.execute('UPDATE users SET default_wallet_id = ?, updated_at = ? WHERE id = ?', [
          id,
          now,
          userId,
        ]);
      }
    });

    return this.getWalletDetail(userId, id);
  }

  public async updateWallet(
    userId: string,
    walletId: string,
    input: {
      name?: string;
      type?: WalletType;
      openingBalance?: number;
      openingBalanceDate?: string;
      icon?: string;
      color?: string;
    }
  ): Promise<Wallet> {
    const existing = await this.db.queryOne<WalletWithBalanceRow>(
      'SELECT * FROM wallets WHERE id = ? AND user_id = ?',
      [walletId, userId]
    );

    if (!existing) throw notFound('Wallet not found.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw badRequest('Wallet name cannot be empty.');
    if (input.openingBalance !== undefined && !Number.isSafeInteger(input.openingBalance)) {
      throw badRequest('Opening balance must be an integer rupiah amount.');
    }

    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE wallets
       SET name = ?, type = ?, opening_balance = ?, opening_balance_date = ?, icon = ?, color = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextName,
        input.type ?? existing.type,
        input.openingBalance ?? Number(existing.opening_balance),
        input.openingBalanceDate ?? existing.opening_balance_date,
        input.icon ?? existing.icon,
        input.color ?? existing.color,
        now,
        walletId,
        userId,
      ]
    );

    return this.getWalletDetail(userId, walletId);
  }

  public async archiveWallet(userId: string, walletId: string, isArchived = true): Promise<Wallet> {
    const existing = await this.db.queryOne<{ id: string }>(
      'SELECT id FROM wallets WHERE id = ? AND user_id = ?',
      [walletId, userId]
    );

    if (!existing) throw notFound('Wallet not found.');

    const now = new Date().toISOString();
    await this.db.transaction(async (tx) => {
      await tx.execute(
        'UPDATE wallets SET is_archived = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [isArchived ? 1 : 0, now, walletId, userId]
      );

      if (isArchived) {
        await tx.execute(
          'UPDATE users SET default_wallet_id = NULL, updated_at = ? WHERE id = ? AND default_wallet_id = ?',
          [now, userId, walletId]
        );
      }
    });

    return this.getWalletDetail(userId, walletId);
  }

  public async adjustBalance(
    userId: string,
    walletId: string,
    input: { targetBalance: number; reason: string; adjustedAt?: string }
  ): Promise<WalletDetail> {
    if (!Number.isSafeInteger(input.targetBalance)) {
      throw badRequest('Target balance must be an integer rupiah amount.');
    }
    const reason = input.reason.trim();
    if (!reason) {
      throw badRequest('An adjustment reason is required for audit records.');
    }

    await this.db.transaction(async (tx) => {
      const row = await tx.queryOne<WalletWithBalanceRow>(
        `${WALLET_BALANCE_SQL} WHERE w.user_id = ? AND w.id = ?`,
        [userId, walletId]
      );

      if (!row) throw notFound('Wallet not found.');
      if (Number(row.is_archived) === 1) {
        throw badRequest('Cannot adjust balance of an archived wallet.');
      }

      const previousBalance = computeCurrentBalance(row);
      const delta = input.targetBalance - previousBalance;
      const now = new Date().toISOString();
      const adjustedAt = input.adjustedAt || now;

      await tx.execute(
        `INSERT INTO wallet_adjustments (id, user_id, wallet_id, previous_balance, new_balance, delta, reason, adjusted_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          userId,
          walletId,
          previousBalance,
          input.targetBalance,
          delta,
          reason,
          adjustedAt,
          now,
        ]
      );
    });

    return this.getWalletDetail(userId, walletId);
  }
}
