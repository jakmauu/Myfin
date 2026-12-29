import crypto from 'node:crypto';
import type { MatchType, MerchantRule } from '@myfin/shared';
import type { DatabaseManager } from '../database/connection.js';
import { badRequest, notFound } from '../utils/errors.js';

interface MerchantRuleRow {
  id: string;
  user_id: string;
  merchant_pattern: string;
  category_id: string;
  category_name: string;
  match_type: MatchType;
  priority: number;
  created_at: string;
  updated_at: string;
}

function mapRule(row: MerchantRuleRow): MerchantRule {
  return {
    id: row.id,
    merchantPattern: row.merchant_pattern,
    categoryId: row.category_id,
    categoryName: row.category_name,
    matchType: row.match_type,
    priority: Number(row.priority),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class MerchantRuleService {
  constructor(private readonly db: DatabaseManager) {}

  public async listRules(userId: string): Promise<MerchantRule[]> {
    const rows = await this.db.query<MerchantRuleRow>(
      `SELECT r.*, c.name AS category_name
       FROM merchant_rules r
       INNER JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = ?
       ORDER BY
         CASE r.match_type WHEN 'confirmed' THEN 1 WHEN 'exact' THEN 2 ELSE 3 END,
         r.priority DESC,
         r.merchant_pattern ASC`,
      [userId]
    );

    return rows.map(mapRule);
  }

  public async upsertRule(
    userId: string,
    input: {
      merchantPattern: string;
      categoryId: string;
      matchType: MatchType;
      priority?: number;
    }
  ): Promise<MerchantRule> {
    const pattern = input.merchantPattern.trim();
    if (!pattern) throw badRequest('Merchant pattern is required.');

    const cat = await this.db.queryOne<{ id: string }>(
      'SELECT id FROM categories WHERE id = ? AND user_id = ?',
      [input.categoryId, userId]
    );
    if (!cat) throw badRequest('Category does not exist.');

    const now = new Date().toISOString();
    const priority =
      input.priority ?? (input.matchType === 'confirmed' ? 100 : input.matchType === 'exact' ? 50 : 10);

    const existing = await this.db.queryOne<{ id: string }>(
      'SELECT id FROM merchant_rules WHERE user_id = ? AND lower(merchant_pattern) = lower(?) AND match_type = ?',
      [userId, pattern, input.matchType]
    );

    let id: string;
    if (existing) {
      id = existing.id;
      await this.db.execute(
        'UPDATE merchant_rules SET merchant_pattern = ?, category_id = ?, priority = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [pattern, input.categoryId, priority, now, id, userId]
      );
    } else {
      id = crypto.randomUUID();
      await this.db.execute(
        `INSERT INTO merchant_rules (id, user_id, merchant_pattern, category_id, match_type, priority, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, pattern, input.categoryId, input.matchType, priority, now, now]
      );
    }

    const row = (await this.db.queryOne<MerchantRuleRow>(
      `SELECT r.*, c.name AS category_name
       FROM merchant_rules r
       INNER JOIN categories c ON c.id = r.category_id
       WHERE r.id = ?`,
      [id]
    ))!;

    return mapRule(row);
  }

  public async updateRule(
    userId: string,
    ruleId: string,
    input: {
      merchantPattern?: string;
      categoryId?: string;
      matchType?: MatchType;
      priority?: number;
    }
  ): Promise<MerchantRule> {
    const existing = await this.db.queryOne<Omit<MerchantRuleRow, 'category_name'>>(
      'SELECT * FROM merchant_rules WHERE id = ? AND user_id = ?',
      [ruleId, userId]
    );

    if (!existing) throw notFound('Merchant rule not found.');

    const nextPattern =
      input.merchantPattern !== undefined ? input.merchantPattern.trim() : existing.merchant_pattern;
    if (!nextPattern) throw badRequest('Merchant pattern cannot be empty.');

    const nextCategoryId = input.categoryId ?? existing.category_id;
    const cat = await this.db.queryOne<{ id: string }>(
      'SELECT id FROM categories WHERE id = ? AND user_id = ?',
      [nextCategoryId, userId]
    );
    if (!cat) throw badRequest('Category does not exist.');

    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE merchant_rules
       SET merchant_pattern = ?, category_id = ?, match_type = ?, priority = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextPattern,
        nextCategoryId,
        input.matchType ?? existing.match_type,
        input.priority ?? Number(existing.priority),
        now,
        ruleId,
        userId,
      ]
    );

    const row = (await this.db.queryOne<MerchantRuleRow>(
      `SELECT r.*, c.name AS category_name
       FROM merchant_rules r
       INNER JOIN categories c ON c.id = r.category_id
       WHERE r.id = ?`,
      [ruleId]
    ))!;

    return mapRule(row);
  }

  public async deleteRule(userId: string, ruleId: string): Promise<void> {
    const res = await this.db.execute('DELETE FROM merchant_rules WHERE id = ? AND user_id = ?', [
      ruleId,
      userId,
    ]);
    if (res.rowsAffected === 0) throw notFound('Merchant rule not found.');
  }
}
