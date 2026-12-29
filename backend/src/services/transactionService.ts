import crypto from 'node:crypto';
import type { InputSource, Transaction, TransactionType } from '@myfin/shared';
import { getDateRangeUtc } from '@myfin/shared';
import type { DatabaseManager, DbExecutor, SqlArgs } from '../database/connection.js';
import { badRequest, notFound } from '../utils/errors.js';

interface TransactionJoinedRow {
  id: string;
  user_id: string;
  wallet_id: string;
  wallet_name: string;
  destination_wallet_id: string | null;
  destination_wallet_name: string | null;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  transaction_type: TransactionType;
  amount: number;
  merchant: string;
  description: string | null;
  notes: string | null;
  transaction_datetime: string;
  input_source: InputSource;
  idempotency_key: string | null;
  receipt_reference: string | null;
  created_at: string;
  updated_at: string;
}

const TRANSACTION_SELECT_SQL = `
  SELECT
    t.*,
    w.name AS wallet_name,
    dw.name AS destination_wallet_name,
    c.name AS category_name,
    c.icon AS category_icon,
    c.color AS category_color
  FROM transactions t
  INNER JOIN wallets w ON w.id = t.wallet_id
  LEFT JOIN wallets dw ON dw.id = t.destination_wallet_id
  LEFT JOIN categories c ON c.id = t.category_id
`;

function mapTransaction(row: TransactionJoinedRow): Transaction {
  return {
    id: row.id,
    walletId: row.wallet_id,
    walletName: row.wallet_name,
    destinationWalletId: row.destination_wallet_id,
    destinationWalletName: row.destination_wallet_name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    transactionType: row.transaction_type,
    amount: Number(row.amount),
    merchant: row.merchant,
    description: row.description,
    notes: row.notes,
    transactionDatetime: row.transaction_datetime,
    inputSource: row.input_source,
    idempotencyKey: row.idempotency_key,
    receiptReference: row.receipt_reference,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface CreateTransactionInput {
  transactionType: TransactionType;
  amount: number;
  walletId: string;
  destinationWalletId?: string | null;
  categoryId?: string | null;
  merchant: string;
  description?: string | null;
  notes?: string | null;
  transactionDatetime?: string;
  inputSource?: InputSource;
  idempotencyKey?: string | null;
  receiptReference?: string | null;
  transferFee?: number;
  feeCategoryId?: string | null;
  rememberMerchantRule?: boolean;
}

export interface UpdateTransactionInput {
  transactionType?: TransactionType;
  amount?: number;
  walletId?: string;
  destinationWalletId?: string | null;
  categoryId?: string | null;
  merchant?: string;
  description?: string | null;
  notes?: string | null;
  transactionDatetime?: string;
}

export interface ListTransactionsQuery {
  search?: string;
  type?: TransactionType;
  walletId?: string;
  categoryId?: string;
  startDate?: string;
  endDate?: string;
  sort?: 'newest' | 'oldest' | 'amount_desc' | 'amount_asc';
  limit?: number;
  offset?: number;
  timezone: string;
}

export class TransactionService {
  constructor(private readonly db: DatabaseManager) {}

  private async getWalletOwned(
    runner: DbExecutor,
    userId: string,
    walletId: string
  ): Promise<{ id: string; name: string; is_archived: number }> {
    const wallet = await runner.queryOne<{ id: string; name: string; is_archived: number }>(
      'SELECT id, name, is_archived FROM wallets WHERE id = ? AND user_id = ?',
      [walletId, userId]
    );
    if (!wallet) throw badRequest('Selected wallet does not exist.');
    return wallet;
  }

  private async validateCategory(
    runner: DbExecutor,
    userId: string,
    categoryId: string | null | undefined,
    transactionType: TransactionType,
    allowArchivedId?: string | null
  ): Promise<string | null> {
    if (transactionType === 'transfer') return null;
    if (!categoryId) return null;

    const cat = await runner.queryOne<{
      id: string;
      transaction_type: 'income' | 'expense';
      is_archived: number;
    }>('SELECT id, transaction_type, is_archived FROM categories WHERE id = ? AND user_id = ?', [
      categoryId,
      userId,
    ]);

    if (!cat) throw badRequest('Selected category does not exist.');
    if (cat.transaction_type !== transactionType) {
      throw badRequest(`Category must belong to ${transactionType} type.`);
    }
    if (Number(cat.is_archived) === 1 && cat.id !== allowArchivedId) {
      throw badRequest('Archived categories cannot be assigned to new transactions.');
    }
    return cat.id;
  }

  public async getById(userId: string, id: string): Promise<Transaction> {
    const row = await this.db.queryOne<TransactionJoinedRow>(
      `${TRANSACTION_SELECT_SQL} WHERE t.user_id = ? AND t.id = ?`,
      [userId, id]
    );
    if (!row) throw notFound('Transaction not found.');
    return mapTransaction(row);
  }

  public async listTransactions(
    userId: string,
    query: ListTransactionsQuery
  ): Promise<{ items: Transaction[]; total: number; limit: number; offset: number }> {
    const clauses: string[] = ['t.user_id = ?'];
    const params: SqlArgs = [userId];

    if (query.type) {
      clauses.push('t.transaction_type = ?');
      params.push(query.type);
    }

    if (query.walletId) {
      clauses.push('(t.wallet_id = ? OR t.destination_wallet_id = ?)');
      params.push(query.walletId, query.walletId);
    }

    if (query.categoryId) {
      if (query.categoryId === 'uncategorized') {
        clauses.push("t.category_id IS NULL AND t.transaction_type != 'transfer'");
      } else {
        clauses.push('t.category_id = ?');
        params.push(query.categoryId);
      }
    }

    if (query.search && query.search.trim()) {
      const like = `%${query.search.trim()}%`;
      clauses.push(
        "(t.merchant LIKE ? OR COALESCE(t.description, '') LIKE ? OR COALESCE(t.notes, '') LIKE ?)"
      );
      params.push(like, like, like);
    }

    if (query.startDate && query.endDate) {
      const { startIso, endIso } = getDateRangeUtc(query.startDate, query.endDate, query.timezone);
      clauses.push('t.transaction_datetime >= ? AND t.transaction_datetime < ?');
      params.push(startIso, endIso);
    } else if (query.startDate) {
      const { startIso } = getDateRangeUtc(query.startDate, query.startDate, query.timezone);
      clauses.push('t.transaction_datetime >= ?');
      params.push(startIso);
    } else if (query.endDate) {
      const { endIso } = getDateRangeUtc(query.endDate, query.endDate, query.timezone);
      clauses.push('t.transaction_datetime < ?');
      params.push(endIso);
    }

    const whereSql = clauses.join(' AND ');

    let orderSql = 't.transaction_datetime DESC, t.created_at DESC';
    switch (query.sort) {
      case 'oldest':
        orderSql = 't.transaction_datetime ASC, t.created_at ASC';
        break;
      case 'amount_desc':
        orderSql = 't.amount DESC, t.transaction_datetime DESC';
        break;
      case 'amount_asc':
        orderSql = 't.amount ASC, t.transaction_datetime DESC';
        break;
      default:
        break;
    }

    const limit = Math.min(Math.max(query.limit ?? 30, 1), 200);
    const offset = Math.max(query.offset ?? 0, 0);

    const totalRow = await this.db.queryOne<{ count: number }>(
      `SELECT COUNT(*) AS count FROM transactions t WHERE ${whereSql}`,
      params
    );

    const rows = await this.db.query<TransactionJoinedRow>(
      `${TRANSACTION_SELECT_SQL}
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return {
      items: rows.map(mapTransaction),
      total: Number(totalRow?.count ?? 0),
      limit,
      offset,
    };
  }

  public async createTransaction(
    userId: string,
    input: CreateTransactionInput
  ): Promise<{ transaction: Transaction; feeTransaction: Transaction | null; deduplicated: boolean }> {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw badRequest('Transaction amount must be a positive integer rupiah value.');
    }

    const idempotencyKey = input.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await this.db.queryOne<{ id: string }>(
        'SELECT id FROM transactions WHERE user_id = ? AND idempotency_key = ?',
        [userId, idempotencyKey]
      );
      if (existing) {
        return {
          transaction: await this.getById(userId, existing.id),
          feeTransaction: null,
          deduplicated: true,
        };
      }
    }

    const sourceWallet = await this.getWalletOwned(this.db, userId, input.walletId);
    if (Number(sourceWallet.is_archived) === 1) {
      throw badRequest('Cannot record new transactions on an archived wallet.');
    }

    let destinationWalletId: string | null = null;
    let destinationWalletName = '';
    if (input.transactionType === 'transfer') {
      if (!input.destinationWalletId) {
        throw badRequest('Destination wallet is required for transfers.');
      }
      if (input.destinationWalletId === input.walletId) {
        throw badRequest('Source and destination wallets must be different.');
      }
      const destWallet = await this.getWalletOwned(this.db, userId, input.destinationWalletId);
      if (Number(destWallet.is_archived) === 1) {
        throw badRequest('Cannot transfer to an archived wallet.');
      }
      destinationWalletId = destWallet.id;
      destinationWalletName = destWallet.name;
    }

    const categoryId = await this.validateCategory(
      this.db,
      userId,
      input.categoryId,
      input.transactionType
    );

    const transferFee = input.transferFee ?? 0;
    if (transferFee !== 0) {
      if (input.transactionType !== 'transfer') {
        throw badRequest('Transfer fee is only allowed on transfer transactions.');
      }
      if (!Number.isSafeInteger(transferFee) || transferFee < 0) {
        throw badRequest('Transfer fee must be a non-negative integer rupiah amount.');
      }
    }

    const merchant =
      input.merchant.trim() ||
      (input.transactionType === 'transfer' ? `Transfer to ${destinationWalletName}` : '');

    if (!merchant) {
      throw badRequest('Merchant or description is required.');
    }

    const now = new Date().toISOString();
    const txDatetime = input.transactionDatetime
      ? new Date(input.transactionDatetime).toISOString()
      : now;

    const txId = crypto.randomUUID();
    let feeTxId: string | null = null;

    await this.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO transactions (
           id, user_id, wallet_id, destination_wallet_id, category_id,
           transaction_type, amount, merchant, description, notes,
           transaction_datetime, input_source, idempotency_key, receipt_reference,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          txId,
          userId,
          sourceWallet.id,
          destinationWalletId,
          categoryId,
          input.transactionType,
          input.amount,
          merchant,
          input.description?.trim() || null,
          input.notes?.trim() || null,
          txDatetime,
          input.inputSource || 'manual',
          idempotencyKey,
          input.receiptReference?.trim() || null,
          now,
          now,
        ]
      );

      if (input.transactionType === 'transfer' && transferFee > 0) {
        let resolvedFeeCategoryId = input.feeCategoryId
          ? await this.validateCategory(tx, userId, input.feeCategoryId, 'expense')
          : null;

        if (!resolvedFeeCategoryId) {
          const fallbackCat = await tx.queryOne<{ id: string }>(
            `SELECT id FROM categories
             WHERE user_id = ? AND transaction_type = 'expense' AND is_archived = 0
               AND lower(name) IN ('bills', 'other')
             ORDER BY CASE lower(name) WHEN 'bills' THEN 1 ELSE 2 END
             LIMIT 1`,
            [userId]
          );
          resolvedFeeCategoryId = fallbackCat?.id ?? null;
        }

        feeTxId = crypto.randomUUID();
        await tx.execute(
          `INSERT INTO transactions (
             id, user_id, wallet_id, destination_wallet_id, category_id,
             transaction_type, amount, merchant, description, notes,
             transaction_datetime, input_source, idempotency_key, receipt_reference,
             created_at, updated_at
           ) VALUES (?, ?, ?, NULL, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          [
            feeTxId,
            userId,
            sourceWallet.id,
            resolvedFeeCategoryId,
            transferFee,
            `Transfer Fee (${sourceWallet.name} → ${destinationWalletName})`,
            `Fee for transfer ${txId}`,
            input.notes?.trim() || null,
            txDatetime,
            input.inputSource || 'manual',
            idempotencyKey ? `${idempotencyKey}:fee` : null,
            now,
            now,
          ]
        );
      }

      if (
        input.rememberMerchantRule &&
        categoryId &&
        input.transactionType !== 'transfer' &&
        merchant.length >= 2
      ) {
        const existingRule = await tx.queryOne<{ id: string }>(
          `SELECT id FROM merchant_rules
           WHERE user_id = ? AND lower(merchant_pattern) = lower(?) AND match_type = 'confirmed'`,
          [userId, merchant]
        );

        if (existingRule) {
          await tx.execute(
            'UPDATE merchant_rules SET category_id = ?, priority = 100, updated_at = ? WHERE id = ?',
            [categoryId, now, existingRule.id]
          );
        } else {
          await tx.execute(
            `INSERT INTO merchant_rules (id, user_id, merchant_pattern, category_id, match_type, priority, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'confirmed', 100, ?, ?)`,
            [crypto.randomUUID(), userId, merchant, categoryId, now, now]
          );
        }
      }
    });

    return {
      transaction: await this.getById(userId, txId),
      feeTransaction: feeTxId ? await this.getById(userId, feeTxId) : null,
      deduplicated: false,
    };
  }

  public async updateTransaction(
    userId: string,
    id: string,
    input: UpdateTransactionInput
  ): Promise<Transaction> {
    const existing = await this.db.queryOne<{
      id: string;
      wallet_id: string;
      destination_wallet_id: string | null;
      category_id: string | null;
      transaction_type: TransactionType;
      amount: number;
      merchant: string;
      description: string | null;
      notes: string | null;
      transaction_datetime: string;
    }>('SELECT * FROM transactions WHERE id = ? AND user_id = ?', [id, userId]);

    if (!existing) throw notFound('Transaction not found.');

    const nextType = input.transactionType ?? existing.transaction_type;
    const nextAmount = input.amount ?? Number(existing.amount);
    if (!Number.isSafeInteger(nextAmount) || nextAmount <= 0) {
      throw badRequest('Transaction amount must be a positive integer rupiah value.');
    }

    const nextWalletId = input.walletId ?? existing.wallet_id;
    const sourceWallet = await this.getWalletOwned(this.db, userId, nextWalletId);
    if (nextWalletId !== existing.wallet_id && Number(sourceWallet.is_archived) === 1) {
      throw badRequest('Cannot move a transaction to an archived wallet.');
    }

    let nextDestWalletId: string | null = null;
    if (nextType === 'transfer') {
      const candidateDest =
        input.destinationWalletId !== undefined
          ? input.destinationWalletId
          : existing.destination_wallet_id;
      if (!candidateDest) {
        throw badRequest('Destination wallet is required for transfers.');
      }
      if (candidateDest === nextWalletId) {
        throw badRequest('Source and destination wallets must be different.');
      }
      const destWallet = await this.getWalletOwned(this.db, userId, candidateDest);
      if (candidateDest !== existing.destination_wallet_id && Number(destWallet.is_archived) === 1) {
        throw badRequest('Cannot transfer to an archived wallet.');
      }
      nextDestWalletId = destWallet.id;
    }

    const candidateCategory =
      input.categoryId !== undefined ? input.categoryId : existing.category_id;
    const nextCategoryId = await this.validateCategory(
      this.db,
      userId,
      nextType === 'transfer' ? null : candidateCategory,
      nextType,
      existing.category_id
    );

    const nextMerchant =
      input.merchant !== undefined ? input.merchant.trim() : existing.merchant;
    if (!nextMerchant) throw badRequest('Merchant or description cannot be empty.');

    const nextDesc =
      input.description !== undefined
        ? input.description?.trim() || null
        : existing.description;
    const nextNotes =
      input.notes !== undefined ? input.notes?.trim() || null : existing.notes;
    const nextDatetime = input.transactionDatetime
      ? new Date(input.transactionDatetime).toISOString()
      : existing.transaction_datetime;

    const now = new Date().toISOString();

    await this.db.execute(
      `UPDATE transactions
       SET wallet_id = ?, destination_wallet_id = ?, category_id = ?,
           transaction_type = ?, amount = ?, merchant = ?,
           description = ?, notes = ?, transaction_datetime = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextWalletId,
        nextDestWalletId,
        nextCategoryId,
        nextType,
        nextAmount,
        nextMerchant,
        nextDesc,
        nextNotes,
        nextDatetime,
        now,
        id,
        userId,
      ]
    );

    return this.getById(userId, id);
  }

  public async deleteTransaction(userId: string, id: string): Promise<void> {
    const res = await this.db.execute('DELETE FROM transactions WHERE id = ? AND user_id = ?', [
      id,
      userId,
    ]);
    if (res.rowsAffected === 0) throw notFound('Transaction not found.');
  }

  public async getQuickSuggestions(userId: string): Promise<{
    recentCategoryIds: string[];
    recentMerchants: Array<{
      merchant: string;
      categoryId: string | null;
      walletId: string;
      transactionType: TransactionType;
    }>;
  }> {
    const recentCats = await this.db.query<{ category_id: string }>(
      `SELECT category_id, MAX(transaction_datetime) AS last_used
       FROM transactions
       WHERE user_id = ? AND category_id IS NOT NULL
       GROUP BY category_id
       ORDER BY last_used DESC
       LIMIT 6`,
      [userId]
    );

    const recentMerchants = await this.db.query<{
      merchant: string;
      category_id: string | null;
      wallet_id: string;
      transaction_type: TransactionType;
    }>(
      `SELECT merchant, category_id, wallet_id, transaction_type, MAX(transaction_datetime) AS last_used
       FROM transactions
       WHERE user_id = ? AND transaction_type != 'transfer'
       GROUP BY lower(merchant)
       ORDER BY last_used DESC
       LIMIT 8`,
      [userId]
    );

    return {
      recentCategoryIds: recentCats.map((r) => r.category_id),
      recentMerchants: recentMerchants.map((r) => ({
        merchant: r.merchant,
        categoryId: r.category_id,
        walletId: r.wallet_id,
        transactionType: r.transaction_type,
      })),
    };
  }
}
