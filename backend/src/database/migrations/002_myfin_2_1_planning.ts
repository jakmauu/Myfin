import type { Migration } from './001_initial_schema.js';

export const migration002: Migration = {
  version: 2,
  name: '002_myfin_2_1_planning',
  statements: [
    `CREATE TABLE IF NOT EXISTS saving_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      target_amount INTEGER NOT NULL CHECK (target_amount > 0),
      saved_amount INTEGER NOT NULL DEFAULT 0 CHECK (saved_amount >= 0),
      target_date TEXT,
      icon TEXT NOT NULL DEFAULT 'target',
      color TEXT NOT NULL DEFAULT '#a9d9b6',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_saving_goals_user ON saving_goals(user_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS saving_goal_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      goal_id TEXT NOT NULL,
      delta INTEGER NOT NULL,
      previous_amount INTEGER NOT NULL,
      new_amount INTEGER NOT NULL CHECK (new_amount >= 0),
      note TEXT,
      recorded_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (goal_id) REFERENCES saving_goals(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_saving_goal_entries_goal ON saving_goal_entries(user_id, goal_id, recorded_at DESC)`,
    `CREATE TABLE IF NOT EXISTS scheduled_bills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      due_date TEXT NOT NULL,
      frequency TEXT NOT NULL CHECK (frequency IN ('once', 'weekly', 'monthly')),
      wallet_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'bell',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_scheduled_bills_user ON scheduled_bills(user_id, due_date)`,
    `CREATE TABLE IF NOT EXISTS bill_payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      bill_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      due_date TEXT NOT NULL,
      paid_date TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      created_at TEXT NOT NULL,
      UNIQUE(bill_id, due_date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (bill_id) REFERENCES scheduled_bills(id) ON DELETE CASCADE,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_bill_payments_bill ON bill_payments(user_id, bill_id, due_date DESC)`,
  ],
};
