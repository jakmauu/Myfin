import fs from 'node:fs';
import path from 'node:path';
import type { Client, InValue, Transaction } from '@libsql/client';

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
      return res.rows.map((r) =>
        rowToObject<T>(res.columns, Array.from(r as unknown as Iterable<unknown>))
      );
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      args: SqlArgs = []
    ): Promise<T | undefined> {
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
  const candidate = (tursoUrl && tursoUrl.trim()) || databasePath;

  if (candidate === ':memory:') {
    return { url: ':memory:', isRemote: false };
  }
  if (
    candidate.startsWith('libsql://') ||
    candidate.startsWith('https://') ||
    candidate.startsWith('http://')
  ) {
    return { url: candidate, isRemote: true };
  }
  if (candidate.startsWith('file:')) {
    return { url: candidate, isRemote: false };
  }

  const dir = path.dirname(candidate);
  fs.mkdirSync(dir, { recursive: true });
  const normalized = candidate.replace(/\\/g, '/');
  return { url: `file:${normalized}`, isRemote: false };
}

export class DatabaseManager implements DbExecutor {
  private client: Client | null = null;
  private clientPromise: Promise<Client> | null = null;
  public readonly url: string;
  public readonly isRemote: boolean;
  private readonly authToken?: string;

  constructor(options: {
    databasePath: string;
    tursoDatabaseUrl?: string;
    tursoAuthToken?: string;
  }) {
    const resolved = toLibsqlUrl(options.databasePath, options.tursoDatabaseUrl);
    this.url = resolved.url;
    this.isRemote = resolved.isRemote;
    this.authToken = options.tursoAuthToken || undefined;
  }

  private async getClient(): Promise<Client> {
    if (this.client) return this.client;
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        if (this.isRemote) {
          // Pure-JS HTTP/WebSocket client: zero native binaries (safe on Vercel Serverless!)
          const { createClient } = await import('@libsql/client/web');
          const httpUrl = this.url.startsWith('libsql://')
            ? this.url.replace(/^libsql:\/\//, 'https://')
            : this.url;
          return createClient({
            url: httpUrl,
            ...(this.authToken ? { authToken: this.authToken } : {}),
          });
        }
        const { createClient } = await import('@libsql/client');
        return createClient({
          url: this.url,
          ...(this.authToken ? { authToken: this.authToken } : {}),
        });
      })();
    }
    this.client = await this.clientPromise;
    return this.client;
  }

  public async initializePragmas(): Promise<void> {
    const client = await this.getClient();
    await client.execute('PRAGMA foreign_keys = ON');
    if (!this.isRemote && this.url !== ':memory:') {
      try {
        await client.execute('PRAGMA journal_mode = WAL');
        await client.execute('PRAGMA busy_timeout = 5000');
      } catch {
        // ignore if unsupported
      }
    }
  }

  public async query<T = Record<string, unknown>>(sql: string, args: SqlArgs = []): Promise<T[]> {
    const client = await this.getClient();
    return wrapRunner(client).query<T>(sql, args);
  }

  public async queryOne<T = Record<string, unknown>>(
    sql: string,
    args: SqlArgs = []
  ): Promise<T | undefined> {
    const client = await this.getClient();
    return wrapRunner(client).queryOne<T>(sql, args);
  }

  public async execute(sql: string, args: SqlArgs = []): Promise<{ rowsAffected: number }> {
    const client = await this.getClient();
    return wrapRunner(client).execute(sql, args);
  }

  public async executeMultiple(sql: string): Promise<void> {
    const client = await this.getClient();
    await client.executeMultiple(sql);
  }

  public async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const client = await this.getClient();
    const tx = await client.transaction('write');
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

  public close(): void {
    try {
      this.client?.close();
    } catch {
      // ignore
    }
    this.client = null;
    this.clientPromise = null;
  }
}
