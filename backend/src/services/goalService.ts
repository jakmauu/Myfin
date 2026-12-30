import crypto from 'node:crypto';
import type { SavingGoal, SavingGoalEntry, SavingGoalsResponse } from '@myfin/shared';
import type { DatabaseManager } from '../database/connection.js';
import { badRequest, notFound } from '../utils/errors.js';

interface GoalRow {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  saved_amount: number;
  target_date: string | null;
  icon: string;
  color: string;
  created_at: string;
  updated_at: string;
}

interface GoalEntryRow {
  id: string;
  goal_id: string;
  delta: number;
  previous_amount: number;
  new_amount: number;
  note: string | null;
  recorded_at: string;
}

function mapGoal(row: GoalRow, entries?: SavingGoalEntry[]): SavingGoal {
  const targetAmount = Number(row.target_amount);
  const savedAmount = Number(row.saved_amount);
  return {
    id: row.id,
    name: row.name,
    targetAmount,
    savedAmount,
    remainingAmount: Math.max(0, targetAmount - savedAmount),
    progressPercent: targetAmount > 0 ? Math.round((savedAmount / targetAmount) * 100) : 0,
    targetDate: row.target_date,
    icon: row.icon,
    color: row.color,
    isCompleted: savedAmount >= targetAmount,
    ...(entries ? { recentEntries: entries } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class GoalService {
  constructor(private readonly db: DatabaseManager) {}

  public async listGoals(userId: string): Promise<SavingGoalsResponse> {
    const rows = await this.db.query<GoalRow>(
      'SELECT * FROM saving_goals WHERE user_id = ? ORDER BY created_at ASC',
      [userId]
    );

    const entryRows = await this.db.query<GoalEntryRow>(
      `SELECT id, goal_id, delta, previous_amount, new_amount, note, recorded_at
       FROM saving_goal_entries
       WHERE user_id = ?
       ORDER BY recorded_at DESC, created_at DESC`,
      [userId]
    );

    const entriesByGoal = new Map<string, SavingGoalEntry[]>();
    for (const e of entryRows) {
      const list = entriesByGoal.get(e.goal_id) ?? [];
      if (list.length < 5) {
        list.push({
          id: e.id,
          goalId: e.goal_id,
          delta: Number(e.delta),
          previousAmount: Number(e.previous_amount),
          newAmount: Number(e.new_amount),
          note: e.note,
          recordedAt: e.recorded_at,
        });
        entriesByGoal.set(e.goal_id, list);
      }
    }

    const goals = rows.map((r) => mapGoal(r, entriesByGoal.get(r.id) ?? []));
    const totalSaved = goals.reduce((s, g) => s + g.savedAmount, 0);
    const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);

    return { goals, totalSaved, totalTarget };
  }

  public async getById(userId: string, goalId: string): Promise<SavingGoal> {
    const row = await this.db.queryOne<GoalRow>(
      'SELECT * FROM saving_goals WHERE id = ? AND user_id = ?',
      [goalId, userId]
    );
    if (!row) throw notFound('Saving goal not found.');

    const entryRows = await this.db.query<GoalEntryRow>(
      `SELECT id, goal_id, delta, previous_amount, new_amount, note, recorded_at
       FROM saving_goal_entries
       WHERE user_id = ? AND goal_id = ?
       ORDER BY recorded_at DESC, created_at DESC
       LIMIT 10`,
      [userId, goalId]
    );

    return mapGoal(
      row,
      entryRows.map((e) => ({
        id: e.id,
        goalId: e.goal_id,
        delta: Number(e.delta),
        previousAmount: Number(e.previous_amount),
        newAmount: Number(e.new_amount),
        note: e.note,
        recordedAt: e.recorded_at,
      }))
    );
  }

  public async createGoal(
    userId: string,
    input: {
      name: string;
      targetAmount: number;
      savedAmount?: number;
      targetDate?: string | null;
      icon?: string;
      color?: string;
    }
  ): Promise<SavingGoal> {
    const name = input.name.trim();
    if (!name) throw badRequest('Goal name is required.');
    if (!Number.isSafeInteger(input.targetAmount) || input.targetAmount <= 0) {
      throw badRequest('Target amount must be a positive integer rupiah value.');
    }
    const savedAmount = input.savedAmount ?? 0;
    if (!Number.isSafeInteger(savedAmount) || savedAmount < 0) {
      throw badRequest('Saved amount must be a non-negative integer rupiah value.');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await this.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO saving_goals (id, user_id, name, target_amount, saved_amount, target_date, icon, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          userId,
          name,
          input.targetAmount,
          savedAmount,
          input.targetDate || null,
          input.icon || 'target',
          input.color || '#a9d9b6',
          now,
          now,
        ]
      );

      if (savedAmount > 0) {
        await tx.execute(
          `INSERT INTO saving_goal_entries (id, user_id, goal_id, delta, previous_amount, new_amount, note, recorded_at, created_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
          [crypto.randomUUID(), userId, id, savedAmount, savedAmount, 'Saldo awal target', now, now]
        );
      }
    });

    return this.getById(userId, id);
  }

  public async updateGoal(
    userId: string,
    goalId: string,
    input: {
      name?: string;
      targetAmount?: number;
      savedAmount?: number;
      targetDate?: string | null;
      icon?: string;
      color?: string;
    }
  ): Promise<SavingGoal> {
    const existing = await this.db.queryOne<GoalRow>(
      'SELECT * FROM saving_goals WHERE id = ? AND user_id = ?',
      [goalId, userId]
    );
    if (!existing) throw notFound('Saving goal not found.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw badRequest('Goal name cannot be empty.');

    const nextTarget = input.targetAmount ?? Number(existing.target_amount);
    if (!Number.isSafeInteger(nextTarget) || nextTarget <= 0) {
      throw badRequest('Target amount must be a positive integer.');
    }

    const prevSaved = Number(existing.saved_amount);
    const nextSaved = input.savedAmount ?? prevSaved;
    if (!Number.isSafeInteger(nextSaved) || nextSaved < 0) {
      throw badRequest('Saved amount must be non-negative.');
    }

    const now = new Date().toISOString();
    await this.db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE saving_goals
         SET name = ?, target_amount = ?, saved_amount = ?, target_date = ?, icon = ?, color = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        [
          nextName,
          nextTarget,
          nextSaved,
          input.targetDate !== undefined ? input.targetDate || null : existing.target_date,
          input.icon ?? existing.icon,
          input.color ?? existing.color,
          now,
          goalId,
          userId,
        ]
      );

      if (nextSaved !== prevSaved) {
        await tx.execute(
          `INSERT INTO saving_goal_entries (id, user_id, goal_id, delta, previous_amount, new_amount, note, recorded_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            userId,
            goalId,
            nextSaved - prevSaved,
            prevSaved,
            nextSaved,
            'Pembaruan target',
            now,
            now,
          ]
        );
      }
    });

    return this.getById(userId, goalId);
  }

  /**
   * Records independent savings goal progress without modifying wallet balances.
   */
  public async recordProgress(
    userId: string,
    goalId: string,
    input: { amount: number; direction: 'add' | 'subtract'; note?: string | null }
  ): Promise<SavingGoal> {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw badRequest('Progress amount must be a positive integer rupiah value.');
    }

    await this.db.transaction(async (tx) => {
      const existing = await tx.queryOne<GoalRow>(
        'SELECT * FROM saving_goals WHERE id = ? AND user_id = ?',
        [goalId, userId]
      );
      if (!existing) throw notFound('Saving goal not found.');

      const prevSaved = Number(existing.saved_amount);
      const delta = input.direction === 'add' ? input.amount : -input.amount;
      const nextSaved = prevSaved + delta;
      if (nextSaved < 0) {
        throw badRequest('Cannot reduce saved progress below Rp0.');
      }

      const now = new Date().toISOString();
      await tx.execute(
        'UPDATE saving_goals SET saved_amount = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [nextSaved, now, goalId, userId]
      );

      await tx.execute(
        `INSERT INTO saving_goal_entries (id, user_id, goal_id, delta, previous_amount, new_amount, note, recorded_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          userId,
          goalId,
          delta,
          prevSaved,
          nextSaved,
          input.note?.trim() || null,
          now,
          now,
        ]
      );
    });

    return this.getById(userId, goalId);
  }

  public async deleteGoal(userId: string, goalId: string): Promise<void> {
    const res = await this.db.execute(
      'DELETE FROM saving_goals WHERE id = ? AND user_id = ?',
      [goalId, userId]
    );
    if (res.rowsAffected === 0) throw notFound('Saving goal not found.');
  }
}
