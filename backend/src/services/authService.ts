import crypto from 'node:crypto';
import type { UserProfile, ThemeMode } from '@myfin/shared';
import { isValidTimeZone } from '@myfin/shared';
import type { AppConfig } from '../config.js';
import type { DatabaseManager } from '../database/connection.js';
import { seedDefaultCategoriesAndRules } from '../database/seeds/defaultSeeds.js';
import { generateRandomToken, hashPassword, hashToken, verifyPassword } from '../utils/crypto.js';
import { badRequest, conflict, notFound, unauthorized } from '../utils/errors.js';

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  default_wallet_id: string | null;
  currency: string;
  timezone: string;
  theme: ThemeMode;
  retain_receipts: number;
  created_at: string;
  updated_at: string;
}

export interface SessionContext {
  user: UserProfile;
  csrfToken: string;
  tokenHash: string;
  expiresAt: string;
}

function mapUser(row: UserRow): UserProfile {
  return {
    id: row.id,
    username: row.username,
    defaultWalletId: row.default_wallet_id,
    currency: row.currency,
    timezone: row.timezone,
    theme: row.theme,
    retainReceipts: Number(row.retain_receipts) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class AuthService {
  constructor(
    private readonly db: DatabaseManager,
    private readonly config: AppConfig
  ) {}

  public async hasAnyUser(): Promise<boolean> {
    const row = await this.db.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM users');
    return Number(row?.count ?? 0) > 0;
  }

  public async createInitialUser(
    username: string,
    password: string,
    options?: { allowReplace?: boolean; timezone?: string }
  ): Promise<UserProfile> {
    const trimmedUser = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(trimmedUser)) {
      throw badRequest('Username must be 3-32 characters (letters, numbers, ., _, -).');
    }
    if (password.length < 10) {
      throw badRequest('Password must be at least 10 characters long.');
    }

    const existing = await this.db.queryOne<{ id: string; username: string }>(
      'SELECT id, username FROM users LIMIT 1'
    );

    if (existing && !options?.allowReplace) {
      throw conflict(`An account already exists (${existing.username}). MYFIN is single-user.`);
    }

    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    const tz =
      options?.timezone && isValidTimeZone(options.timezone)
        ? options.timezone
        : this.config.defaultTimezone;

    if (existing && options?.allowReplace) {
      await this.db.execute(
        'UPDATE users SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?',
        [trimmedUser, passwordHash, now, existing.id]
      );
      await this.invalidateAllSessionsForUser(existing.id);
      const updated = (await this.db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [
        existing.id,
      ]))!;
      return mapUser(updated);
    }

    const userId = crypto.randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, username, password_hash, default_wallet_id, currency, timezone, theme, retain_receipts, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'IDR', ?, 'dark', 0, ?, ?)`,
        [userId, trimmedUser, passwordHash, tz, now, now]
      );
      await seedDefaultCategoriesAndRules(tx, userId);
    });

    const row = (await this.db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]))!;
    return mapUser(row);
  }

  public async login(
    username: string,
    password: string,
    userAgent?: string
  ): Promise<{ sessionToken: string; csrfToken: string; expiresAt: string; user: UserProfile }> {
    const trimmed = username.trim().toLowerCase();
    const row = await this.db.queryOne<UserRow>(
      'SELECT * FROM users WHERE lower(username) = ?',
      [trimmed]
    );

    if (!row) {
      await verifyPassword(password, '$2a$12$invalidhashpaddingtopreventtimingattack00000000000000000');
      throw unauthorized('Invalid username or password.', 'INVALID_CREDENTIALS');
    }

    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      throw unauthorized('Invalid username or password.', 'INVALID_CREDENTIALS');
    }

    await this.cleanupExpiredSessions();

    const sessionToken = generateRandomToken(32);
    const tokenHash = hashToken(sessionToken, this.config.sessionSecret);
    const csrfToken = generateRandomToken(24);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.config.sessionTtlDays * 24 * 60 * 60 * 1000
    ).toISOString();

    await this.db.execute(
      `INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at, user_agent, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        tokenHash,
        row.id,
        csrfToken,
        expiresAt,
        userAgent ? userAgent.slice(0, 255) : null,
        now.toISOString(),
        now.toISOString(),
      ]
    );

    return {
      sessionToken,
      csrfToken,
      expiresAt,
      user: mapUser(row),
    };
  }

  public async getSession(sessionToken: string): Promise<SessionContext | null> {
    if (!sessionToken) return null;
    const tokenHash = hashToken(sessionToken, this.config.sessionSecret);
    const nowIso = new Date().toISOString();

    const row = await this.db.queryOne<
      UserRow & { token_hash: string; csrf_token: string; expires_at: string }
    >(
      `SELECT s.token_hash, s.csrf_token, s.expires_at, u.*
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
      [tokenHash]
    );

    if (!row) return null;

    if (row.expires_at <= nowIso) {
      await this.db.execute('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
      return null;
    }

    await this.db.execute('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?', [
      nowIso,
      tokenHash,
    ]);

    return {
      user: mapUser(row),
      csrfToken: row.csrf_token,
      tokenHash: row.token_hash,
      expiresAt: row.expires_at,
    };
  }

  public async logout(sessionToken: string): Promise<void> {
    if (!sessionToken) return;
    const tokenHash = hashToken(sessionToken, this.config.sessionSecret);
    await this.db.execute('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
  }

  public async invalidateAllSessions(): Promise<void> {
    await this.db.execute('DELETE FROM sessions');
  }

  public async invalidateAllSessionsForUser(userId: string): Promise<void> {
    await this.db.execute('DELETE FROM sessions WHERE user_id = ?', [userId]);
  }

  public async cleanupExpiredSessions(): Promise<void> {
    await this.db.execute('DELETE FROM sessions WHERE expires_at <= ?', [new Date().toISOString()]);
  }

  public async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentTokenHash: string
  ): Promise<void> {
    if (newPassword.length < 10) {
      throw badRequest('New password must be at least 10 characters long.');
    }
    const row = await this.db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!row) throw notFound('User not found.');

    const matches = await verifyPassword(currentPassword, row.password_hash);
    if (!matches) {
      throw unauthorized('Current password is incorrect.', 'INVALID_PASSWORD');
    }

    const newHash = await hashPassword(newPassword);
    const now = new Date().toISOString();

    await this.db.transaction(async (tx) => {
      await tx.execute('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
        newHash,
        now,
        userId,
      ]);
      await tx.execute('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', [
        userId,
        currentTokenHash,
      ]);
    });
  }

  public async updateSettings(
    userId: string,
    input: {
      defaultWalletId?: string | null;
      timezone?: string;
      theme?: ThemeMode;
      retainReceipts?: boolean;
    }
  ): Promise<UserProfile> {
    const row = await this.db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!row) throw notFound('User not found.');

    if (input.timezone !== undefined && !isValidTimeZone(input.timezone)) {
      throw badRequest(`Unsupported timezone: ${input.timezone}`);
    }

    if (input.defaultWalletId !== undefined && input.defaultWalletId !== null) {
      const wallet = await this.db.queryOne<{ id: string; is_archived: number }>(
        'SELECT id, is_archived FROM wallets WHERE id = ? AND user_id = ?',
        [input.defaultWalletId, userId]
      );
      if (!wallet) throw badRequest('Selected default wallet does not exist.');
      if (Number(wallet.is_archived) === 1) {
        throw badRequest('Archived wallets cannot be set as default.');
      }
    }

    const nextDefaultWallet =
      input.defaultWalletId !== undefined ? input.defaultWalletId : row.default_wallet_id;
    const nextTz = input.timezone ?? row.timezone;
    const nextTheme = input.theme ?? row.theme;
    const nextRetain =
      input.retainReceipts !== undefined ? (input.retainReceipts ? 1 : 0) : Number(row.retain_receipts);
    const now = new Date().toISOString();

    await this.db.execute(
      `UPDATE users
       SET default_wallet_id = ?, timezone = ?, theme = ?, retain_receipts = ?, updated_at = ?
       WHERE id = ?`,
      [nextDefaultWallet, nextTz, nextTheme, nextRetain, now, userId]
    );

    const updated = (await this.db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]))!;
    return mapUser(updated);
  }
}
