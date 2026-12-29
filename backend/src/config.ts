import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

export interface AppConfig {
  nodeEnv: string;
  isProd: boolean;
  isVercel: boolean;
  port: number;
  host: string;
  databasePath: string;
  tursoDatabaseUrl: string;
  tursoAuthToken: string;
  backupDir: string;
  receiptDir: string;
  sessionSecret: string;
  setupToken: string;
  sessionTtlDays: number;
  cookieSecure: boolean;
  trustProxy: number | boolean;
  frontendOrigin: string;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
  defaultTimezone: string;
  appVersion: string;
}

export function loadConfig(): AppConfig {
  const rootDir = path.resolve(process.cwd(), process.cwd().endsWith('backend') ? '..' : '.');
  const resolveFromRoot = (p: string) =>
    p === ':memory:' || p.startsWith('libsql://') || p.startsWith('https://') || p.startsWith('file:')
      ? p
      : path.isAbsolute(p)
        ? p
        : path.resolve(rootDir, p);

  const isVercel = Boolean(process.env.VERCEL);
  const tursoDatabaseUrl = (process.env.TURSO_DATABASE_URL || '').trim();
  const tursoAuthToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

  if (isVercel && !tursoDatabaseUrl) {
    throw new Error(
      'TURSO_DATABASE_URL is required when deploying MYFIN on Vercel so financial data is persisted safely.'
    );
  }

  const sessionSecret =
    process.env.SESSION_SECRET ||
    (isProd ? '' : 'dev-only-session-secret-do-not-use-in-production');

  if (isProd && (!sessionSecret || sessionSecret.length < 32 || sessionSecret.includes('change-this'))) {
    throw new Error('SESSION_SECRET must be set to a strong random string (>= 32 chars) in production.');
  }

  return {
    nodeEnv: process.env.NODE_ENV || (isVercel ? 'production' : 'development'),
    isProd,
    isVercel,
    port: Number.parseInt(process.env.PORT || '4000', 10),
    host: process.env.HOST || '0.0.0.0',
    databasePath: resolveFromRoot(process.env.DATABASE_PATH || './data/myfin.db'),
    tursoDatabaseUrl,
    tursoAuthToken,
    backupDir: resolveFromRoot(process.env.BACKUP_DIR || './data/backups'),
    receiptDir: resolveFromRoot(process.env.RECEIPT_DIR || './data/receipts'),
    sessionSecret,
    setupToken: (process.env.MYFIN_SETUP_TOKEN || '').trim(),
    sessionTtlDays: Number.parseInt(process.env.SESSION_TTL_DAYS || '14', 10),
    cookieSecure:
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : isProd,
    trustProxy:
      process.env.TRUST_PROXY === 'true' || isVercel
        ? 1
        : Number.parseInt(process.env.TRUST_PROXY || '0', 10) || false,
    frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    loginRateLimitMax: Number.parseInt(process.env.LOGIN_RATE_LIMIT_MAX || '10', 10),
    loginRateLimitWindowMs: Number.parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || '900000', 10),
    defaultTimezone: process.env.DEFAULT_TIMEZONE || 'Asia/Jakarta',
    appVersion: '1.0.0',
  };
}
