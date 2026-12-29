import crypto from 'node:crypto';
import type { BudgetItem, BudgetsResponse, BudgetStatus } from '@myfin/shared';
import { getPeriodInTz, getPeriodUtcRange } from '@myfin/shared';
import type { DatabaseManager } from '../database/connection.js';
import { badRequest, notFound } from '../utils/errors.js';

interface BudgetRow {
  id: string;
  user_id: string;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  period: string;
  amount: number;
  created_at: string;
  updated_at: string;
}

export function computeBudgetStatus(spent: number, amount: number): BudgetStatus {
  if (amount <= 0) return 'normal';
  if (spent > amount) return 'over';
  if (spent === amount) return 'reached';
  if (spent / amount >= 0.8) return 'approaching';
  return 'normal';
}

export class BudgetService {
  constructor(private readonly db: DatabaseManager) {}

  public async getBudgetsForPeriod(
    userId: string,
    periodInput: string | undefined,
    timezone: string
  ): Promise<BudgetsResponse> {
    const period =
      periodInput && /^\d{4}-\d{2}$/.test(periodInput)
        ? periodInput
        : getPeriodInTz(new Date(), timezone);

    const { startIso, endIso } = getPeriodUtcRange(period, timezone);

    const budgetRows = await this.db.query<BudgetRow>(
      `SELECT b.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
       FROM budgets b
       LEFT JOIN categories c ON c.id = b.category_id
       WHERE b.user_id = ? AND b.period = ?
       ORDER BY b.category_id IS NOT NULL ASC, c.name ASC`,
      [userId, period]
    );

    const spendingByCatRows = await this.db.query<{ category_id: string | null; spent: number }>(
      `SELECT category_id, COALESCE(SUM(amount), 0) AS spent
       FROM transactions
       WHERE user_id = ?
         AND transaction_type = 'expense'
         AND transaction_datetime >= ?
         AND transaction_datetime < ?
       GROUP BY category_id`,
      [userId, startIso, endIso]
    );

    const spentByCategory = new Map<string, number>();
    let totalSpent = 0;
    for (const r of spendingByCatRows) {
      const s = Number(r.spent);
      totalSpent += s;
      if (r.category_id) {
        spentByCategory.set(r.category_id, s);
      }
    }

    let overall: BudgetItem | null = null;
    const categories: BudgetItem[] = [];

    for (const row of budgetRows) {
      const amount = Number(row.amount);
      const spent = row.category_id ? (spentByCategory.get(row.category_id) ?? 0) : totalSpent;
      const remaining = amount - spent;
      const utilizationPercent = Math.round((spent / amount) * 100);
      const item: BudgetItem = {
        id: row.id,
        categoryId: row.category_id,
        categoryName: row.category_name,
        categoryIcon: row.category_icon,
        categoryColor: row.category_color,
        period: row.period,
        amount,
        spent,
        remaining,
        utilizationPercent,
        status: computeBudgetStatus(spent, amount),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };

      if (row.category_id === null) {
        overall = item;
      } else {
        categories.push(item);
      }
    }

    const periodRows = await this.db.query<{ period: string }>(
      'SELECT DISTINCT period FROM budgets WHERE user_id = ? ORDER BY period DESC',
      [userId]
    );
    const periodSet = new Set(periodRows.map((p) => p.period));
    periodSet.add(period);
    periodSet.add(getPeriodInTz(new Date(), timezone));

    return {
      period,
      overall,
      categories,
      totalSpent,
      availablePeriods: Array.from(periodSet).sort().reverse(),
    };
  }

  public async upsertBudget(
    userId: string,
    input: { period: string; categoryId?: string | null; amount: number },
    timezone: string
  ): Promise<BudgetItem> {
    if (!/^\d{4}-\d{2}$/.test(input.period)) {
      throw badRequest('Budget period must be in YYYY-MM format.');
    }
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw badRequest('Budget amount must be a positive integer rupiah value.');
    }

    const categoryId = input.categoryId ?? null;
    if (categoryId) {
      const cat = await this.db.queryOne<{ id: string; transaction_type: string }>(
        'SELECT id, transaction_type FROM categories WHERE id = ? AND user_id = ?',
        [categoryId, userId]
      );
      if (!cat) throw badRequest('Selected category does not exist.');
      if (cat.transaction_type !== 'expense') {
        throw badRequest('Budgets can only be configured for expense categories.');
      }
    }

    const now = new Date().toISOString();
    const existing = categoryId
      ? await this.db.queryOne<{ id: string }>(
          'SELECT id FROM budgets WHERE user_id = ? AND period = ? AND category_id = ?',
          [userId, input.period, categoryId]
        )
      : await this.db.queryOne<{ id: string }>(
          'SELECT id FROM budgets WHERE user_id = ? AND period = ? AND category_id IS NULL',
          [userId, input.period]
        );

    let id: string;
    if (existing) {
      id = existing.id;
      await this.db.execute(
        'UPDATE budgets SET amount = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [input.amount, now, id, userId]
      );
    } else {
      id = crypto.randomUUID();
      await this.db.execute(
        `INSERT INTO budgets (id, user_id, category_id, period, amount, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, categoryId, input.period, input.amount, now, now]
      );
    }

    const response = await this.getBudgetsForPeriod(userId, input.period, timezone);
    const matched =
      categoryId === null ? response.overall : response.categories.find((c) => c.id === id);

    if (!matched) throw notFound('Budget not found after saving.');
    return matched;
  }

  public async updateBudget(
    userId: string,
    budgetId: string,
    amount: number,
    timezone: string
  ): Promise<BudgetItem> {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw badRequest('Budget amount must be a positive integer rupiah value.');
    }

    const existing = await this.db.queryOne<{
      id: string;
      period: string;
      category_id: string | null;
    }>('SELECT id, period, category_id FROM budgets WHERE id = ? AND user_id = ?', [
      budgetId,
      userId,
    ]);

    if (!existing) throw notFound('Budget not found.');

    await this.db.execute(
      'UPDATE budgets SET amount = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [amount, new Date().toISOString(), budgetId, userId]
    );

    const response = await this.getBudgetsForPeriod(userId, existing.period, timezone);
    const matched =
      existing.category_id === null
        ? response.overall
        : response.categories.find((c) => c.id === budgetId);

    if (!matched) throw notFound('Budget not found.');
    return matched;
  }

  public async deleteBudget(userId: string, budgetId: string): Promise<void> {
    const res = await this.db.execute('DELETE FROM budgets WHERE id = ? AND user_id = ?', [
      budgetId,
      userId,
    ]);
    if (res.rowsAffected === 0) throw notFound('Budget not found.');
  }
}
