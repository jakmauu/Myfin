import crypto from 'node:crypto';
import type { Category } from '@myfin/shared';
import type { DatabaseManager, SqlArgs } from '../database/connection.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';

interface CategoryRow {
  id: string;
  user_id: string;
  name: string;
  transaction_type: 'income' | 'expense';
  icon: string;
  color: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    transactionType: row.transaction_type,
    icon: row.icon,
    color: row.color,
    isArchived: Number(row.is_archived) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class CategoryService {
  constructor(private readonly db: DatabaseManager) {}

  public async listCategories(
    userId: string,
    options?: { includeArchived?: boolean; transactionType?: 'income' | 'expense' }
  ): Promise<Category[]> {
    const clauses = ['user_id = ?'];
    const params: SqlArgs = [userId];

    if (!options?.includeArchived) {
      clauses.push('is_archived = 0');
    }
    if (options?.transactionType) {
      clauses.push('transaction_type = ?');
      params.push(options.transactionType);
    }

    const rows = await this.db.query<CategoryRow>(
      `SELECT * FROM categories WHERE ${clauses.join(' AND ')}
       ORDER BY is_archived ASC, transaction_type ASC, name ASC`,
      params
    );

    return rows.map(mapCategory);
  }

  public async createCategory(
    userId: string,
    input: {
      name: string;
      transactionType: 'income' | 'expense';
      icon?: string;
      color?: string;
    }
  ): Promise<Category> {
    const name = input.name.trim();
    if (!name) throw badRequest('Category name is required.');

    const existing = await this.db.queryOne<{ id: string }>(
      'SELECT id FROM categories WHERE user_id = ? AND lower(name) = lower(?) AND transaction_type = ?',
      [userId, name, input.transactionType]
    );
    if (existing) {
      throw conflict(`Category "${name}" already exists for ${input.transactionType}.`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await this.db.execute(
      `INSERT INTO categories (id, user_id, name, transaction_type, icon, color, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        userId,
        name,
        input.transactionType,
        input.icon || 'tag',
        input.color || '#58836A',
        now,
        now,
      ]
    );

    const row = (await this.db.queryOne<CategoryRow>('SELECT * FROM categories WHERE id = ?', [id]))!;
    return mapCategory(row);
  }

  public async updateCategory(
    userId: string,
    categoryId: string,
    input: {
      name?: string;
      icon?: string;
      color?: string;
      isArchived?: boolean;
    }
  ): Promise<Category> {
    const existing = await this.db.queryOne<CategoryRow>(
      'SELECT * FROM categories WHERE id = ? AND user_id = ?',
      [categoryId, userId]
    );

    if (!existing) throw notFound('Category not found.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw badRequest('Category name cannot be empty.');

    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await this.db.queryOne<{ id: string }>(
        'SELECT id FROM categories WHERE user_id = ? AND lower(name) = lower(?) AND transaction_type = ? AND id != ?',
        [userId, nextName, existing.transaction_type, categoryId]
      );
      if (dup) {
        throw conflict(`Category "${nextName}" already exists.`);
      }
    }

    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE categories
       SET name = ?, icon = ?, color = ?, is_archived = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextName,
        input.icon ?? existing.icon,
        input.color ?? existing.color,
        input.isArchived !== undefined ? (input.isArchived ? 1 : 0) : Number(existing.is_archived),
        now,
        categoryId,
        userId,
      ]
    );

    const row = (await this.db.queryOne<CategoryRow>('SELECT * FROM categories WHERE id = ?', [
      categoryId,
    ]))!;
    return mapCategory(row);
  }
}
