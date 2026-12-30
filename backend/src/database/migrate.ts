import type { DatabaseManager } from './connection.js';
import {
  applyMigrationStatements,
  migration001,
  type Migration,
} from './migrations/001_initial_schema.js';
import { migration002 } from './migrations/002_myfin_2_1_planning.js';

export const MIGRATIONS: Migration[] = [migration001, migration002];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export async function runMigrations(db: DatabaseManager): Promise<number[]> {
  await db.initializePragmas();

  await db.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);

  const existingRows = await db.query<{ version: number }>(
    'SELECT version FROM schema_migrations'
  );
  const appliedVersions = new Set(existingRows.map((r) => Number(r.version)));

  const newlyApplied: number[] = [];

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) continue;

    await applyMigrationStatements(db, migration.statements);
    await db.execute(
      'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      [migration.version, migration.name, new Date().toISOString()]
    );

    newlyApplied.push(migration.version);
  }

  return newlyApplied;
}
