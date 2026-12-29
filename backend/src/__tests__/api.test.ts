import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app.js';
import type { AppConfig } from '../config.js';

function createTestConfig(tmpDir: string, setupToken = ''): AppConfig {
  return {
    nodeEnv: 'test',
    isProd: false,
    isVercel: false,
    port: 0,
    host: '127.0.0.1',
    databasePath: path.join(tmpDir, 'test.db'),
    tursoDatabaseUrl: '',
    tursoAuthToken: '',
    backupDir: path.join(tmpDir, 'backups'),
    receiptDir: path.join(tmpDir, 'receipts'),
    sessionSecret: 'test-session-secret-with-more-than-32-characters-1234',
    setupToken,
    sessionTtlDays: 7,
    cookieSecure: false,
    trustProxy: false,
    frontendOrigin: 'http://localhost:5173',
    loginRateLimitMax: 100,
    loginRateLimitWindowMs: 60_000,
    defaultTimezone: 'Asia/Jakarta',
    appVersion: '1.0.0',
  };
}

async function loginAgent(app: AppInstance['app'], username: string, password: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password });
  expect(res.status).toBe(200);
  const csrfToken = res.body.csrfToken as string;
  expect(csrfToken).toBeTruthy();
  return { agent, csrfToken, user: res.body.user };
}

describe('MYFIN Backend API & Finance Engine (libSQL / Turso Ready)', () => {
  let tmpDir: string;
  let config: AppConfig;
  let instance: AppInstance;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'myfin-test-'));
    config = createTestConfig(tmpDir);
    instance = await createApp(config);
    await instance.authService.createInitialUser('owner', 'StrongPassphrase#2026');
  });

  afterEach(() => {
    instance.dbManager.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Windows libSQL file handle release may lag briefly in temp dir
    }
  });

  it('supports one-time web setup protected by MYFIN_SETUP_TOKEN and blocks reuse', async () => {
    const setupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'myfin-setup-'));
    const setupCfg = createTestConfig(setupDir, 'one-time-vercel-setup-secret');
    const fresh = await createApp(setupCfg);
    try {
      const statusBefore = await request(fresh.app).get('/api/auth/status');
      expect(statusBefore.body.initialized).toBe(false);
      expect(statusBefore.body.webSetupEnabled).toBe(true);

      const badToken = await request(fresh.app).post('/api/auth/setup').send({
        setupToken: 'wrong-token-1234',
        username: 'admin',
        password: 'ValidPassword#2026',
      });
      expect(badToken.status).toBe(403);

      const okSetup = await request(fresh.app).post('/api/auth/setup').send({
        setupToken: 'one-time-vercel-setup-secret',
        username: 'admin',
        password: 'ValidPassword#2026',
      });
      expect(okSetup.status).toBe(201);
      expect(okSetup.body.user.username).toBe('admin');

      const secondAttempt = await request(fresh.app).post('/api/auth/setup').send({
        setupToken: 'one-time-vercel-setup-secret',
        username: 'hacker',
        password: 'ValidPassword#2026',
      });
      expect(secondAttempt.status).toBe(409);
    } finally {
      fresh.dbManager.close();
      try {
        fs.rmSync(setupDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // ignore temp cleanup lag on Windows
      }
    }
  });

  it('enforces authentication, incorrect password rejection, CSRF protection, and session expiration', async () => {
    const unauth = await request(instance.app).get('/api/wallets');
    expect(unauth.status).toBe(401);

    const badLogin = await request(instance.app)
      .post('/api/auth/login')
      .send({ username: 'owner', password: 'WrongPassword123!' });
    expect(badLogin.status).toBe(401);

    const { agent, csrfToken } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');

    const noCsrf = await agent
      .post('/api/wallets')
      .send({ name: 'Mandiri', type: 'bank', openingBalance: 100000 });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('INVALID_CSRF');

    const withCsrf = await agent
      .post('/api/wallets')
      .set('x-csrf-token', csrfToken)
      .send({ name: 'Mandiri', type: 'bank', openingBalance: 100000 });
    expect(withCsrf.status).toBe(201);

    await instance.dbManager.execute(
      "UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z'"
    );
    const expiredRes = await agent.get('/api/auth/me');
    expect(expiredRes.status).toBe(401);
  });

  it('executes the canonical finance test scenario accurately without inflating income/expenses on transfers', async () => {
    const { agent, csrfToken } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');

    const mandiriRes = await agent
      .post('/api/wallets')
      .set('x-csrf-token', csrfToken)
      .send({ name: 'Mandiri', type: 'bank', openingBalance: 1_000_000 });
    const cashRes = await agent
      .post('/api/wallets')
      .set('x-csrf-token', csrfToken)
      .send({ name: 'Cash', type: 'cash', openingBalance: 200_000 });

    const mandiriId = mandiriRes.body.wallet.id as string;
    const cashId = cashRes.body.wallet.id as string;

    const catsRes = await agent.get('/api/categories');
    const foodCat = catsRes.body.categories.find((c: { name: string }) => c.name === 'Food & Drinks');
    const salaryCat = catsRes.body.categories.find((c: { name: string }) => c.name === 'Salary');

    const txDate = '2026-12-15T05:00:00.000Z';

    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 50_000,
        walletId: mandiriId,
        categoryId: foodCat.id,
        merchant: 'Lunch',
        transactionDatetime: txDate,
      });

    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'income',
        amount: 300_000,
        walletId: mandiriId,
        categoryId: salaryCat.id,
        merchant: 'Side Bonus',
        transactionDatetime: txDate,
      });

    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'transfer',
        amount: 100_000,
        walletId: mandiriId,
        destinationWalletId: cashId,
        merchant: 'ATM Withdrawal',
        transactionDatetime: txDate,
      });

    const walletsRes = await agent.get('/api/wallets');
    const mandiri = walletsRes.body.wallets.find((w: { id: string }) => w.id === mandiriId);
    const cash = walletsRes.body.wallets.find((w: { id: string }) => w.id === cashId);

    expect(mandiri.currentBalance).toBe(1_150_000);
    expect(cash.currentBalance).toBe(300_000);

    const overviewRes = await agent.get('/api/analytics/overview?range=month&period=2026-12');
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.totalBalance).toBe(1_450_000);
    expect(overviewRes.body.totalIncome).toBe(300_000);
    expect(overviewRes.body.totalExpense).toBe(50_000);
    expect(overviewRes.body.totalTransfers).toBe(100_000);
    expect(overviewRes.body.netCashFlow).toBe(250_000);
  });

  it('handles editing, deleting, transfer deletion, transfer with fee, idempotency, invalid amounts, and archived wallets', async () => {
    const { agent, csrfToken } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');

    const w1 = (
      await agent
        .post('/api/wallets')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'BCA', type: 'bank', openingBalance: 1_000_000 })
    ).body.wallet;
    const w2 = (
      await agent
        .post('/api/wallets')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'GoPay', type: 'ewallet', openingBalance: 0 })
    ).body.wallet;

    for (const badAmount of [0, -5000, 12.5]) {
      const badRes = await agent
        .post('/api/transactions')
        .set('x-csrf-token', csrfToken)
        .send({
          transactionType: 'expense',
          amount: badAmount,
          walletId: w1.id,
          merchant: 'Bad',
        });
      expect(badRes.status).toBe(400);
    }

    const first = await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 25_000,
        walletId: w1.id,
        merchant: 'Coffee',
        idempotencyKey: 'idem-tx-001',
      });
    const dup = await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 25_000,
        walletId: w1.id,
        merchant: 'Coffee',
        idempotencyKey: 'idem-tx-001',
      });
    expect(first.status).toBe(201);
    expect(dup.status).toBe(200);
    expect(dup.body.deduplicated).toBe(true);

    await agent
      .patch(`/api/transactions/${first.body.transaction.id}`)
      .set('x-csrf-token', csrfToken)
      .send({ amount: 40_000 });
    let bcaDetail = (await agent.get(`/api/wallets/${w1.id}`)).body.wallet;
    expect(bcaDetail.currentBalance).toBe(960_000);

    const trfWithFee = await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'transfer',
        amount: 200_000,
        walletId: w1.id,
        destinationWalletId: w2.id,
        merchant: 'Top up GoPay',
        transferFee: 2_500,
      });
    expect(trfWithFee.status).toBe(201);
    expect(trfWithFee.body.feeTransaction.amount).toBe(2_500);

    bcaDetail = (await agent.get(`/api/wallets/${w1.id}`)).body.wallet;
    let gopayDetail = (await agent.get(`/api/wallets/${w2.id}`)).body.wallet;
    expect(bcaDetail.currentBalance).toBe(757_500);
    expect(gopayDetail.currentBalance).toBe(200_000);

    await agent
      .delete(`/api/transactions/${trfWithFee.body.transaction.id}`)
      .set('x-csrf-token', csrfToken);
    bcaDetail = (await agent.get(`/api/wallets/${w1.id}`)).body.wallet;
    gopayDetail = (await agent.get(`/api/wallets/${w2.id}`)).body.wallet;
    expect(bcaDetail.currentBalance).toBe(957_500);
    expect(gopayDetail.currentBalance).toBe(0);

    const adjRes = await agent
      .post(`/api/wallets/${w1.id}/adjust`)
      .set('x-csrf-token', csrfToken)
      .send({ targetBalance: 950_000, reason: 'Bank statement reconciliation' });
    expect(adjRes.body.wallet.currentBalance).toBe(950_000);
    expect(adjRes.body.wallet.adjustments[0].delta).toBe(-7_500);

    await agent
      .post(`/api/wallets/${w2.id}/archive`)
      .set('x-csrf-token', csrfToken)
      .send({ isArchived: true });
    const blockedTx = await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 10_000,
        walletId: w2.id,
        merchant: 'Blocked',
      });
    expect(blockedTx.status).toBe(400);
  });

  it('computes budgets, categories, timezone filtering, CSV formula safety, JSON backup/restore, and restart persistence', async () => {
    const { agent, csrfToken } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');

    const wallet = (
      await agent
        .post('/api/wallets')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Mandiri', type: 'bank', openingBalance: 5_000_000 })
    ).body.wallet;

    const customCat = (
      await agent
        .post('/api/categories')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Specialty Coffee', transactionType: 'expense', icon: 'coffee', color: '#B9EDC8' })
    ).body.category;
    const renamedCat = (
      await agent
        .patch(`/api/categories/${customCat.id}`)
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Artisan Coffee' })
    ).body.category;
    expect(renamedCat.name).toBe('Artisan Coffee');

    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 450_000,
        walletId: wallet.id,
        categoryId: customCat.id,
        merchant: '=HYPERLINK("http://evil")',
        transactionDatetime: '2026-12-29T16:30:00.000Z',
      });

    const wibTx = await agent.get('/api/transactions?startDate=2026-12-29&endDate=2026-12-29');
    expect(wibTx.body.total).toBe(1);

    await agent
      .patch('/api/auth/settings')
      .set('x-csrf-token', csrfToken)
      .send({ timezone: 'Asia/Makassar' });
    const witaDec29 = await agent.get('/api/transactions?startDate=2026-12-29&endDate=2026-12-29');
    const witaDec30 = await agent.get('/api/transactions?startDate=2026-12-30&endDate=2026-12-30');
    expect(witaDec29.body.total).toBe(0);
    expect(witaDec30.body.total).toBe(1);

    await agent
      .post('/api/budgets')
      .set('x-csrf-token', csrfToken)
      .send({ period: '2026-12', categoryId: customCat.id, amount: 500_000 });
    const budgetsRes = await agent.get('/api/budgets?period=2026-12');
    expect(budgetsRes.body.categories[0].spent).toBe(450_000);
    expect(budgetsRes.body.categories[0].utilizationPercent).toBe(90);
    expect(budgetsRes.body.categories[0].status).toBe('approaching');

    const csvRes = await agent.get('/api/export/transactions?period=2026-12');
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain(`"'=HYPERLINK(""http://evil"")"`);

    // Download portable JSON backup snapshot
    const backupRes = await agent.get('/api/backup');
    expect(backupRes.status).toBe(200);
    const backupText = backupRes.text;
    expect(JSON.parse(backupText).format).toBe('myfin-backup');

    // Add another transaction AFTER backup
    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 99_000,
        walletId: wallet.id,
        categoryId: customCat.id,
        merchant: 'After Backup Expense',
        transactionDatetime: '2026-12-30T05:00:00.000Z',
      });
    expect((await agent.get('/api/transactions')).body.total).toBe(2);

    // Restore backup -> invalidates sessions & restores pre-mutation state atomically
    const restoreRes = await agent
      .post('/api/restore')
      .set('x-csrf-token', csrfToken)
      .field('confirm', 'RESTORE')
      .attach('backup', Buffer.from(backupText, 'utf8'), 'myfin-backup.json');
    expect(restoreRes.status).toBe(200);

    const afterRestoreMe = await agent.get('/api/auth/me');
    expect(afterRestoreMe.status).toBe(401);

    // Simulate application restart
    instance.dbManager.close();
    instance = await createApp(config);

    const { agent: freshAgent } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');
    const restoredTxs = await freshAgent.get('/api/transactions');
    expect(restoredTxs.body.total).toBe(1);
    const restoredWallet = (await freshAgent.get(`/api/wallets/${wallet.id}`)).body.wallet;
    expect(restoredWallet.currentBalance).toBe(4_550_000);
  });
});
