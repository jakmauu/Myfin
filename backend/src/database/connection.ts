import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client, type InValue, type Transaction } from '@libsql/client';

export type SqlArgs = InValue[];

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, args?: SqlArgs): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, args?: SqlArgs): Promise<T | undefined>;
  execute(sql: string, args?: SqlArgs): Promise<{ rowsAffected: number }>;
}

function rowToObject<T>(columns: string[], row: unknown[]): T {
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < columns.length; i++) {
    const val = row[i];
    obj[columns[i]] = typeof val === 'bigint' ? Number(val) : val;
  }
  return obj as T;
}

function wrapRunner(runner: Pick<Client, 'execute'> | Pick<Transaction, 'execute'>): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(sql: string, args: SqlArgs = []): Promise<T[]> {
      const res = await runner.execute({ sql, args });
      return res.rows.map((r) => rowToObject<T>(res.columns, Array.from(r as unknown as Iterable<unknown>)));
    },
    async queryOne<T = Record<string, unknown>>(sql: string, args: SqlArgs = []): Promise<T | undefined> {
      const res = await runner.execute({ sql, args });
      if (res.rows.length === 0) return undefined;
      return rowToObject<T>(res.columns, Array.from(res.rows[0] as unknown as Iterable<unknown>));
    },
    async execute(sql: string, args: SqlArgs = []): Promise<{ rowsAffected: number }> {
      const res = await runner.execute({ sql, args });
      return { rowsAffected: res.rowsAffected };
    },
  };
}

function toLibsqlUrl(databasePath: string, tursoUrl?: string): { url: string; isRemote: boolean } {
  if (tursoUrl && tursoUrl.trim()) {
    return { url: tursoUrl.trim(), isRemote: true };
  }
  if (databasePath === ':memory:') {
    return { url: ':memory:', isRemote: false };
  }
  if (
    databasePath.startsWith('libsql://') ||
    databasePath.startsWith('https://') ||
    databasePath.startsWith('http://')
  ) {
    return { url: databasePath, isRemote: true };
  }
  if (databasePath.startsWith('file:')) {
    return { url: databasePath, isRemote: false };
  }

  const dir = path.dirname(databasePath);
  fs.mkdirSync(dir, { recursive: true });
  const normalized = databasePath.replace(/\\/g, '/');
  return { url: `file:${normalized}`, isRemote: false };
}

export class DatabaseManager implements DbExecutor {
  private client: Client;
  public readonly url: string;
  public readonly isRemote: boolean;
  private readonly authToken?: string;

  constructor(options: { databasePath: string; tursoDatabaseUrl?: string; tursoAuthToken?: string }) {
    const resolved = toLibsqlUrl(options.databasePath, options.tursoDatabaseUrl);
    this.url = resolved.url;
    this.isRemote = resolved.isRemote;
    this.authToken = options.tursoAuthToken || undefined;
    this.client = this.openClient();
  }

  private openClient(): Client {
    return createClient({
      url: this.url,
      ...(this.authToken ? { authToken: this.authToken } : {}),
    });
  }

  public async initializePragmas(): Promise<void> {
    await this.client.execute('PRAGMA foreign_keys = ON');
    if (!this.isRemote && this.url !== ':memory:') {
      try {
        await this.client.execute('PRAGMA journal_mode = WAL');
        await this.client.execute('PRAGMA busy_timeout = 5000');
      } catch {
        // ignore if unsupported
      }
    }
  }

  public async query<T = Record<string, unknown>>(sql: string, args: SqlArgs = []): Promise<T[]> {
    return wrapRunner(this.client).query<T>(sql, args);
  }

  public async queryOne<T = Record<string, unknown>>(
    sql: string,
    args: SqlArgs = []
  ): Promise<T | undefined> {
    return wrapRunner(this.client).queryOne<T>(sql, args);
  }

  public async execute(sql: string, args: SqlArgs = []): Promise<{ rowsAffected: number }> {
    return wrapRunner(this.client).execute(sql, args);
  }

  public async executeMultiple(sql: string): Promise<void> {
    await this.client.executeMultiple(sql);
  }

  public async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const tx = await this.client.transaction('write');
    try {
      const result = await fn(wrapRunner(tx));
      await tx.commit();
      return result;
    } catch (err) {
      try {
        await tx.rollback();
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      tx.close();
    }
  }

  public reopen(): void {
    try {
      this.client.close();
    } catch {
      // ignore
    }
    this.client = this.openClient();
  }

  public close(): void {
    try {
      this.client.close();
    } catch {
      // ignore
    }
  }
}
