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

  it('computes MYFIN 2.1 Insights (Spending Calendar, Spending Pace, Money Flow Sankey conservation, and Monthly Recap)', async () => {
    const { agent, csrfToken } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');

    const mandiri = (
      await agent
        .post('/api/wallets')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Mandiri', type: 'bank', openingBalance: 2_000_000 })
    ).body.wallet;
    const cash = (
      await agent
        .post('/api/wallets')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Cash', type: 'cash', openingBalance: 500_000 })
    ).body.wallet;

    const cats = (await agent.get('/api/categories')).body.categories;
    const foodId = cats.find((c: { name: string }) => c.name === 'Food & Drinks').id;
    const transportId = cats.find((c: { name: string }) => c.name === 'Transport').id;
    const salaryId = cats.find((c: { name: string }) => c.name === 'Salary').id;

    // Historical completed month: 2026-11 (30 days)
    await agent
      .post('/api/budgets')
      .set('x-csrf-token', csrfToken)
      .send({ period: '2026-11', categoryId: null, amount: 3_000_000 });

    // Previous comparison month 2026-10 expense = 500k
    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 500_000,
        walletId: mandiri.id,
        categoryId: foodId,
        merchant: 'Oct Dinner',
        transactionDatetime: '2026-10-10T05:00:00.000Z',
      });

    // 2026-11 Income 4.000.000, Expenses 600.000 (400k food on Nov 5 + 200k transport on Nov 12), Transfer 300.000 (excluded!)
    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'income',
        amount: 4_000_000,
        walletId: mandiri.id,
        categoryId: salaryId,
        merchant: 'Nov Salary',
        transactionDatetime: '2026-11-01T05:00:00.000Z',
      });
    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 400_000,
        walletId: mandiri.id,
        categoryId: foodId,
        merchant: 'Bistro Nov',
        transactionDatetime: '2026-11-05T05:00:00.000Z',
      });
    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'expense',
        amount: 200_000,
        walletId: cash.id,
        categoryId: transportId,
        merchant: 'SPBU Nov',
        transactionDatetime: '2026-11-12T05:00:00.000Z',
      });
    await agent
      .post('/api/transactions')
      .set('x-csrf-token', csrfToken)
      .send({
        transactionType: 'transfer',
        amount: 300_000,
        walletId: mandiri.id,
        destinationWalletId: cash.id,
        merchant: 'ATM Nov',
        transactionDatetime: '2026-11-06T05:00:00.000Z',
      });

    // 1. Spending Calendar heatmap
    const calRes = await agent.get('/api/analytics/calendar?period=2026-11');
    expect(calRes.status).toBe(200);
    expect(calRes.body.days).toHaveLength(30);
    expect(calRes.body.totalExpense).toBe(600_000);
    expect(calRes.body.activeSpendingDays).toBe(2);
    expect(calRes.body.highestDay).toEqual({ date: '2026-11-05', amount: 400_000 });
    const nov5 = calRes.body.days.find((d: { date: string }) => d.date === '2026-11-05');
    const nov6 = calRes.body.days.find((d: { date: string }) => d.date === '2026-11-06');
    expect(nov5.level).toBe(4);
    expect(nov6.level).toBe(0); // transfer only -> 0 expense intensity
    expect(nov6.transfer).toBe(300_000);

    // 2. Spending Pace
    const paceRes = await agent.get('/api/analytics/pace?period=2026-11');
    expect(paceRes.status).toBe(200);
    expect(paceRes.body.monthlyBudget).toBe(3_000_000);
    expect(paceRes.body.actualExpense).toBe(600_000);
    expect(paceRes.body.remainingBudget).toBe(2_400_000);
    expect(paceRes.body.percentBudgetUsed).toBe(20);
    expect(paceRes.body.daysInMonth).toBe(30);
    expect(paceRes.body.points).toHaveLength(30);
    expect(paceRes.body.points[4].cumulativeExpense).toBe(400_000);
    expect(paceRes.body.points[11].cumulativeExpense).toBe(600_000);

    // 3. Money Flow (Sankey total conservation, transfers excluded)
    const flowRes = await agent.get('/api/analytics/flow?period=2026-11');
    expect(flowRes.status).toBe(200);
    expect(flowRes.body.totalIncome).toBe(4_000_000);
    expect(flowRes.body.totalExpense).toBe(600_000);
    expect(flowRes.body.surplus).toBe(3_400_000);
    expect(flowRes.body.deficit).toBe(0);
    const allocationSum = flowRes.body.allocations.reduce(
      (sum: number, a: { amount: number }) => sum + a.amount,
      0
    );
    expect(allocationSum).toBe(flowRes.body.totalFlow);

    // 4. Monthly Recap (Wrapped)
    const recapRes = await agent.get('/api/analytics/recap?period=2026-11');
    expect(recapRes.status).toBe(200);
    expect(recapRes.body.totalExpense).toBe(600_000);
    expect(recapRes.body.totalIncome).toBe(4_000_000);
    expect(recapRes.body.netCashFlow).toBe(3_400_000);
    expect(recapRes.body.transactionCount).toBe(4);
    expect(recapRes.body.activeExpenseDays).toBe(2);
    expect(recapRes.body.topCategory.name).toBe('Food & Drinks');
    expect(recapRes.body.largestExpense.merchant).toBe('Bistro Nov');
    expect(recapRes.body.comparison.previousExpense).toBe(500_000);
    expect(recapRes.body.comparison.deltaPercent).toBe(20);
  });

  it('persists Saving Goals independently of wallet balances and handles Scheduled Bills with atomic payment, month-end clamping, duplicate prevention, and delete rollback', async () => {
    const { agent, csrfToken } = await loginAgent(instance.app, 'owner', 'StrongPassphrase#2026');

    const mandiri = (
      await agent
        .post('/api/wallets')
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Mandiri', type: 'bank', openingBalance: 1_000_000 })
    ).body.wallet;

    const cats = (await agent.get('/api/categories')).body.categories;
    const billsCatId = cats.find((c: { name: string }) => c.name === 'Bills').id;

    // Saving Goals CRUD + independent progress
    const goalRes = await agent
      .post('/api/goals')
      .set('x-csrf-token', csrfToken)
      .send({
        name: 'Dana Darurat',
        targetAmount: 10_000_000,
        savedAmount: 2_000_000,
        targetDate: '2027-06-30',
        icon: 'shield',
        color: '#a9d9b6',
      });
    expect(goalRes.status).toBe(201);
    const goalId = goalRes.body.goal.id as string;

    const addProg = await agent
      .post(`/api/goals/${goalId}/progress`)
      .set('x-csrf-token', csrfToken)
      .send({ amount: 500_000, direction: 'add' });
    expect(addProg.status).toBe(200);
    expect(addProg.body.goal.savedAmount).toBe(2_500_000);
    expect(addProg.body.goal.progressPercent).toBe(25);

    const subProg = await agent
      .post(`/api/goals/${goalId}/progress`)
      .set('x-csrf-token', csrfToken)
      .send({ amount: 200_000, direction: 'subtract' });
    expect(subProg.body.goal.savedAmount).toBe(2_300_000);

    // Wallet balance MUST NOT be deducted by goal progress!
    let wDetail = (await agent.get(`/api/wallets/${mandiri.id}`)).body.wallet;
    expect(wDetail.currentBalance).toBe(1_000_000);

    // Scheduled Bill anchored on Jan 31 (tests month-end clamping -> Feb 28!)
    const billRes = await agent
      .post('/api/bills')
      .set('x-csrf-token', csrfToken)
      .send({
        name: 'Internet Rumah',
        amount: 350_000,
        dueDate: '2026-01-31',
        frequency: 'monthly',
        walletId: mandiri.id,
        categoryId: billsCatId,
        icon: 'wifi',
      });
    expect(billRes.status).toBe(201);
    const billId = billRes.body.bill.id as string;
    expect(billRes.body.bill.nextDueDate).toBe('2026-01-31');

    // Unpaid future/scheduled bill must NOT affect wallet balance or expenses
    wDetail = (await agent.get(`/api/wallets/${mandiri.id}`)).body.wallet;
    expect(wDetail.currentBalance).toBe(1_000_000);

    // Confirm payment for 2026-01-31 -> creates 1 expense tx and advances cycle to 2026-02-28!
    const payRes = await agent
      .post(`/api/bills/${billId}/pay`)
      .set('x-csrf-token', csrfToken)
      .send({
        dueDate: '2026-01-31',
        amount: 350_000,
        walletId: mandiri.id,
        paidDate: '2026-01-31',
      });
    expect(payRes.status).toBe(201);
    expect(payRes.body.bill.nextDueDate).toBe('2026-02-28');
    const createdTxId = payRes.body.transaction.id as string;

    wDetail = (await agent.get(`/api/wallets/${mandiri.id}`)).body.wallet;
    expect(wDetail.currentBalance).toBe(650_000);

    // Duplicate payment for same cycle rejected with 409!
    const dupPay = await agent
      .post(`/api/bills/${billId}/pay`)
      .set('x-csrf-token', csrfToken)
      .send({
        dueDate: '2026-01-31',
        amount: 350_000,
        walletId: mandiri.id,
        paidDate: '2026-01-31',
      });
    expect(dupPay.status).toBe(409);

    // Pay Feb 28 -> advances back to Mar 31 (preserves anchor day 31!)
    const payFeb = await agent
      .post(`/api/bills/${billId}/pay`)
      .set('x-csrf-token', csrfToken)
      .send({
        dueDate: '2026-02-28',
        amount: 350_000,
        walletId: mandiri.id,
        paidDate: '2026-02-28',
      });
    expect(payFeb.status).toBe(201);
    expect(payFeb.body.bill.nextDueDate).toBe('2026-03-31');

    // Deleting the Feb payment transaction automatically restores bill due date to 2026-02-28!
    await agent
      .delete(`/api/transactions/${payFeb.body.transaction.id}`)
      .set('x-csrf-token', csrfToken);
    const billsAfterDel = (await agent.get('/api/bills')).body.bills;
    const updatedBill = billsAfterDel.find((b: { id: string }) => b.id === billId);
    expect(updatedBill.nextDueDate).toBe('2026-02-28');

    // Delete Jan tx too -> restores to 2026-01-31 & wallet back to 1.000.000
    await agent
      .delete(`/api/transactions/${createdTxId}`)
      .set('x-csrf-token', csrfToken);
    wDetail = (await agent.get(`/api/wallets/${mandiri.id}`)).body.wallet;
    expect(wDetail.currentBalance).toBe(1_000_000);
  });
});
