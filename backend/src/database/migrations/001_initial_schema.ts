import type { DbExecutor } from '../connection.js';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export const migration001: Migration = {
  version: 1,
  name: '001_initial_schema',
  statements: [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      default_wallet_id TEXT,
      currency TEXT NOT NULL DEFAULT 'IDR',
      timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
      theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
      retain_receipts INTEGER NOT NULL DEFAULT 0 CHECK (retain_receipts IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)`,
    `CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('bank', 'ewallet', 'cash', 'savings', 'other')),
      opening_balance INTEGER NOT NULL DEFAULT 0,
      opening_balance_date TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'wallet',
      color TEXT NOT NULL DEFAULT '#58836A',
      is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id)`,
    `CREATE TABLE IF NOT EXISTS wallet_adjustments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      wallet_id TEXT NOT NULL,
      previous_balance INTEGER NOT NULL,
      new_balance INTEGER NOT NULL,
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      adjusted_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_adjustments_wallet ON wallet_adjustments(user_id, wallet_id)`,
    `CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('income', 'expense')),
      icon TEXT NOT NULL DEFAULT 'tag',
      color TEXT NOT NULL DEFAULT '#58836A',
      is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, name, transaction_type),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_categories_user_type ON categories(user_id, transaction_type)`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      wallet_id TEXT NOT NULL,
      destination_wallet_id TEXT,
      category_id TEXT,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('income', 'expense', 'transfer')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      merchant TEXT NOT NULL,
      description TEXT,
      notes TEXT,
      transaction_datetime TEXT NOT NULL,
      input_source TEXT NOT NULL DEFAULT 'manual' CHECK (input_source IN ('manual', 'receipt_scan', 'screenshot_scan', 'csv_import')),
      idempotency_key TEXT,
      receipt_reference TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (
        (transaction_type = 'transfer' AND destination_wallet_id IS NOT NULL AND destination_wallet_id != wallet_id)
        OR
        (transaction_type IN ('income', 'expense') AND destination_wallet_id IS NULL)
      ),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT,
      FOREIGN KEY (destination_wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_user_idempotency
      ON transactions(user_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user_datetime
      ON transactions(user_id, transaction_datetime DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user_wallet
      ON transactions(user_id, wallet_id)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user_dest_wallet
      ON transactions(user_id, destination_wallet_id)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user_category
      ON transactions(user_id, category_id)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user_type_datetime
      ON transactions(user_id, transaction_type, transaction_datetime DESC)`,
    `CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category_id TEXT,
      period TEXT NOT NULL CHECK (length(period) = 7),
      amount INTEGER NOT NULL CHECK (amount > 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_unique_period_cat
      ON budgets(user_id, period, COALESCE(category_id, '__OVERALL__'))`,
    `CREATE INDEX IF NOT EXISTS idx_budgets_user_period
      ON budgets(user_id, period)`,
    `CREATE TABLE IF NOT EXISTS merchant_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      merchant_pattern TEXT NOT NULL,
      category_id TEXT NOT NULL,
      match_type TEXT NOT NULL CHECK (match_type IN ('confirmed', 'exact', 'keyword')),
      priority INTEGER NOT NULL DEFAULT 10,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_merchant_rules_unique
      ON merchant_rules(user_id, lower(merchant_pattern), match_type)`,
    `CREATE INDEX IF NOT EXISTS idx_merchant_rules_user
      ON merchant_rules(user_id)`,
  ],
};

export async function applyMigrationStatements(tx: DbExecutor, statements: string[]): Promise<void> {
  for (const stmt of statements) {
    await tx.execute(stmt);
  }
}
