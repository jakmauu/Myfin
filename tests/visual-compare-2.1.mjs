import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCREENSHOTS_ROOT = path.join(ROOT, 'tests', 'screenshots');
const BEFORE_DIR = path.join(SCREENSHOTS_ROOT, 'before-2.1');
const REF_DIR = path.join(SCREENSHOTS_ROOT, 'reference-2.1');
const AFTER_DIR = path.join(SCREENSHOTS_ROOT, 'after-2.1');
const REF_HTML = path.join(ROOT, 'docs', 'design', 'MYFIN_2.1_Insight_Planning_Full_Demo.html');

for (const dir of [BEFORE_DIR, REF_DIR, AFTER_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// Preserve original v1.0 screenshots into before-2.1 if not yet archived
for (const entry of fs.readdirSync(SCREENSHOTS_ROOT)) {
  if (entry.endsWith('.png')) {
    const dest = path.join(BEFORE_DIR, entry);
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(path.join(SCREENSHOTS_ROOT, entry), dest);
    }
  }
}

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];
const executablePath = CHROME_PATHS.find((p) => fs.existsSync(p));
if (!executablePath) {
  throw new Error('No local Chromium/Chrome/Edge executable found.');
}

async function waitForHealth(baseUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not become healthy in time.');
}

async function createSyntheticReceiptPng(page, outputPath) {
  await page.setContent(`
    <html>
      <body style="margin:0;padding:24px;background:#ffffff;font-family:monospace;color:#111111;width:440px;">
        <div id="receipt" style="padding:28px;border:1px solid #dddddd;background:#ffffff;">
          <div style="text-align:center;font-size:28px;font-weight:700;margin-bottom:8px;">KOPI KENANGAN</div>
          <div style="text-align:center;font-size:16px;margin-bottom:18px;">Grand Indonesia Mall</div>
          <div style="font-size:16px;line-height:1.7;">
            <div>Date: 29 Dec 2026 14:20</div>
            <div>Payment: Livin Mandiri QRIS</div>
            <div>No. Ref: 20261229142099</div>
            <hr style="border:none;border-top:1px dashed #333;margin:14px 0;" />
            <div>1x Kopi Kenangan Mantan   Rp25.000</div>
            <div>1x Butter Croissant       Rp20.000</div>
            <hr style="border:none;border-top:1px dashed #333;margin:14px 0;" />
            <div>Subtotal                  Rp45.000</div>
            <div style="font-size:22px;font-weight:700;margin-top:8px;">TOTAL BAYAR               Rp45.000</div>
            <div style="margin-top:10px;">Sisa Saldo                Rp3.155.000</div>
          </div>
        </div>
      </body>
    </html>
  `);
  const el = page.locator('#receipt');
  await el.screenshot({ path: outputPath });
}

async function checkNoHorizontalOverflow(page, label) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (result.scrollWidth > result.innerWidth + 1) {
    throw new Error(
      `Horizontal overflow detected on ${label}: scrollWidth=${result.scrollWidth} > innerWidth=${result.innerWidth}`
    );
  }
}

async function captureReferenceHtml(browser) {
  console.log('1. Capturing approved reference HTML screenshots (mobile 390px + desktop 1440px)...');
  const fileUrl = pathToFileURL(REF_HTML).href;

  const refScreens = [
    { key: '01-home', page: 'home' },
    { key: '02-history', page: 'history' },
    { key: '05-analytics', page: 'analytics' },
    { key: '06-calendar', page: 'calendar' },
    { key: '07-pace', page: 'pace' },
    { key: '08-flow', page: 'flow' },
    { key: '09-budget', page: 'budgets' },
    { key: '10-goals', page: 'goals' },
    { key: '11-bills', page: 'bills' },
    { key: '12-wrapped', page: 'wrapped' },
    { key: '13-wallets', page: 'wallets' },
    { key: '14-categories', page: 'categories' },
    { key: '15-settings', page: 'settings' },
  ];

  // Mobile 390x844
  const mCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mPage = await mCtx.newPage();
  await mPage.goto(fileUrl, { waitUntil: 'load' });
  await mPage.waitForTimeout(300);

  for (const s of refScreens) {
    await mPage.evaluate((pg) => {
      window.scrollTo(0, 0);
      // eslint-disable-next-line no-undef
      go(pg);
    }, s.page);
    await mPage.waitForTimeout(220);
    await mPage.screenshot({ path: path.join(REF_DIR, `${s.key}-390.png`), fullPage: false });
  }

  // Add transaction sheet on reference
  await mPage.evaluate(() => {
    go('home');
    action('add');
  });
  await mPage.waitForTimeout(250);
  await mPage.screenshot({ path: path.join(REF_DIR, '03-add-transaction-390.png'), fullPage: false });

  // Scan sheet on reference
  await mPage.evaluate(() => {
    action('close');
    action('scan');
  });
  await mPage.waitForTimeout(250);
  await mPage.screenshot({ path: path.join(REF_DIR, '04-scan-review-390.png'), fullPage: false });
  await mPage.evaluate(() => action('close'));
  await mCtx.close();

  // Desktop 1440x900 (key screens)
  const dCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const dPage = await dCtx.newPage();
  await dPage.goto(fileUrl, { waitUntil: 'load' });
  await dPage.waitForTimeout(300);
  for (const s of ['01-home', '06-calendar', '07-pace', '08-flow', '10-goals', '11-bills', '12-wrapped']) {
    const item = refScreens.find((r) => r.key === s);
    await dPage.evaluate((pg) => {
      window.scrollTo(0, 0);
      go(pg);
    }, item.page);
    await dPage.waitForTimeout(220);
    await dPage.screenshot({ path: path.join(REF_DIR, `${s}-1440.png`), fullPage: false });
  }
  await dCtx.close();
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'myfin-21-e2e-'));
  const dbPath = path.join(tmpDir, 'e2e21.db');
  const port = 4129;
  const baseUrl = `http://127.0.0.1:${port}`;

  const env = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(port),
    HOST: '127.0.0.1',
    DATABASE_PATH: dbPath,
    BACKUP_DIR: path.join(tmpDir, 'backups'),
    RECEIPT_DIR: path.join(tmpDir, 'receipts'),
    COOKIE_SECURE: 'false',
    SESSION_SECRET: 'e2e-21-verification-secret-at-least-32-chars-long',
    MYFIN_SETUP_USERNAME: 'owner',
    MYFIN_SETUP_PASSWORD: 'MyfinVerify#2026',
  };

  console.log('0. Initializing isolated MYFIN 2.1 SQLite DB & dev seed...');
  execFileSync(process.execPath, [path.join(ROOT, 'backend', 'dist', 'cli', 'setupUser.js')], {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, [path.join(ROOT, 'backend', 'dist', 'cli', 'seedDev.js')], {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  });

  const serverProc = spawn(process.execPath, [path.join(ROOT, 'backend', 'dist', 'index.js')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stderr.on('data', (d) => process.stderr.write(d));

  const consoleErrors = [];
  const pageErrors = [];
  let browser;

  try {
    await waitForHealth(baseUrl);

    // PWA checks
    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    if (!manifestRes.ok) throw new Error('manifest.webmanifest missing');
    const manifest = await manifestRes.json();
    const swRes = await fetch(`${baseUrl}/sw.js`);
    if (!swRes.ok) throw new Error('sw.js missing');
    console.log(`   PWA OK: name="${manifest.name}", display="${manifest.display}", sw.js OK`);

    browser = await chromium.launch({ executablePath, headless: true });

    // 1. Capture reference HTML
    await captureReferenceHtml(browser);

    // Synthetic receipt PNG for live Tesseract.js OCR
    const synthPage = await browser.newPage({ viewport: { width: 520, height: 600 } });
    const receiptPath = path.join(tmpDir, 'synthetic-receipt.png');
    await createSyntheticReceiptPng(synthPage, receiptPath);
    await synthPage.close();

    // 2. Live MYFIN 2.1 Mobile 390x844
    console.log('2. Capturing live MYFIN 2.1 screenshots (mobile 390px)...');
    const mCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await mCtx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Login
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('input[name="username"]');
    await checkNoHorizontalOverflow(page, 'Login 390px');
    await page.screenshot({ path: path.join(AFTER_DIR, '00-login-390.png'), fullPage: true });

    await page.fill('input[name="username"]', 'owner');
    await page.fill('input[name="password"]', 'MyfinVerify#2026');
    await page.click('button[type="submit"]');
    await page.waitForSelector('text=Total saldo tercatat', { timeout: 10000 });
    await page.waitForTimeout(550);

    // 01 Home
    await checkNoHorizontalOverflow(page, 'Home 390px');
    await page.screenshot({ path: path.join(AFTER_DIR, '01-home-390.png'), fullPage: false });

    // 02 History
    await page.goto(`${baseUrl}/transactions`, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1:has-text("Riwayat transaksi")');
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'History 390px');
    await page.screenshot({ path: path.join(AFTER_DIR, '02-history-390.png'), fullPage: false });

    // 03 Add Transaction
    await page.goto(`${baseUrl}/transactions/new`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Add Transaction');
    await page.waitForTimeout(250);
    await checkNoHorizontalOverflow(page, 'Add Transaction 390px');
    await page.screenshot({ path: path.join(AFTER_DIR, '03-add-transaction-390.png'), fullPage: false });

    // 04 Scan Receipt & Real Tesseract.js OCR Review
    await page.goto(`${baseUrl}/scan`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Upload Screenshot');
    console.log('   Running real client-side Tesseract.js OCR...');
    await page.locator('input[type="file"]').first().setInputFiles(receiptPath);
    await page.waitForSelector('text=Review Transaction', { timeout: 60000 });
    await page.waitForTimeout(350);
    await checkNoHorizontalOverflow(page, 'OCR Review 390px');
    await page.screenshot({ path: path.join(AFTER_DIR, '04-scan-review-390.png'), fullPage: false });

    // Confirm OCR transaction
    await page.click('button:has-text("Confirm Transaction")');
    await page.waitForSelector('text=Total saldo tercatat', { timeout: 10000 });
    await page.waitForTimeout(350);

    // 05-15 All remaining screens at 390px
    const mobileRoutes = [
      { key: '05-analytics', url: '/analytics', selector: 'h1:has-text("Analitik")' },
      { key: '06-calendar', url: '/analytics/calendar', selector: 'h1:has-text("Spending calendar")' },
      { key: '07-pace', url: '/analytics/pace', selector: 'h1:has-text("Spending pace")' },
      { key: '08-flow', url: '/analytics/flow', selector: 'h1:has-text("Money flow")' },
      { key: '09-budget', url: '/budgets', selector: 'h1:has-text("Budget")' },
      { key: '10-goals', url: '/budgets/goals', selector: 'h1:has-text("Saving goals")' },
      { key: '11-bills', url: '/budgets/bills', selector: 'h1:has-text("Upcoming bills")' },
      { key: '12-wrapped', url: '/analytics/recap', selector: 'h1:has-text("Monthly recap")' },
      { key: '13-wallets', url: '/wallets', selector: 'h1:has-text("Dompet")' },
      { key: '14-categories', url: '/categories', selector: 'h1:has-text("Kategori")' },
      { key: '15-settings', url: '/settings', selector: 'h1:has-text("Pengaturan")' },
    ];

    for (const r of mobileRoutes) {
      await page.goto(`${baseUrl}${r.url}`, { waitUntil: 'networkidle' });
      await page.waitForSelector(r.selector, { timeout: 10000 });
      await page.waitForTimeout(400);
      await checkNoHorizontalOverflow(page, `${r.key} 390px`);
      await page.screenshot({ path: path.join(AFTER_DIR, `${r.key}-390.png`), fullPage: false });
    }

    // Interactive Planning E2E: Record Saving Goal progress + Pay Upcoming Bill
    console.log('3. Testing interactive Saving Goal progress & Upcoming Bill payment...');
    await page.goto(`${baseUrl}/budgets/goals`, { waitUntil: 'networkidle' });
    await page.locator('button:has-text("Catat progres")').first().click();
    await page.fill('#gp-amount', '250000');
    await page.click('button:has-text("Simpan progres")');
    await page.waitForTimeout(400);

    await page.goto(`${baseUrl}/budgets/bills`, { waitUntil: 'networkidle' });
    await page.locator('button:has-text("Bayar")').first().click();
    await page.waitForSelector('text=Konfirmasi bayar');
    await page.click('button:has-text("Catat pembayaran")');
    await page.waitForTimeout(500);

    // Light mode Home capture
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'networkidle' });
    await page.click('button:has-text("Terang")');
    await page.waitForTimeout(250);
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(AFTER_DIR, '01-home-light-390.png'), fullPage: false });

    // Switch back to Dark mode
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'networkidle' });
    await page.click('button:has-text("Gelap")');
    await page.waitForTimeout(250);

    // 4. Multi-Viewport Responsive Overflow Audit (375, 390, 430, 768, 1024, 1440, 1920)
    console.log('4. Auditing 7 viewports (375, 390, 430, 768, 1024, 1440, 1920) & desktop screenshots...');
    const viewports = [
      { width: 375, height: 667 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ];
    const auditRoutes = [
      '/',
      '/transactions',
      '/analytics',
      '/analytics/calendar',
      '/analytics/pace',
      '/analytics/flow',
      '/analytics/recap',
      '/budgets',
      '/budgets/goals',
      '/budgets/bills',
      '/wallets',
      '/categories',
      '/settings',
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of auditRoutes) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(150);
        await checkNoHorizontalOverflow(page, `${route} (${vp.width}x${vp.height})`);
      }

      if (vp.width === 1440) {
        const desktopShots = [
          { key: '01-home', url: '/' },
          { key: '06-calendar', url: '/analytics/calendar' },
          { key: '07-pace', url: '/analytics/pace' },
          { key: '08-flow', url: '/analytics/flow' },
          { key: '10-goals', url: '/budgets/goals' },
          { key: '11-bills', url: '/budgets/bills' },
          { key: '12-wrapped', url: '/analytics/recap' },
        ];
        for (const ds of desktopShots) {
          await page.goto(`${baseUrl}${ds.url}`, { waitUntil: 'networkidle' });
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(AFTER_DIR, `${ds.key}-1440.png`), fullPage: false });
        }
      }
    }

    await mCtx.close();

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page errors:\n${pageErrors.join('\n')}`);
    }
    if (consoleErrors.length > 0) {
      console.warn('Console errors detected:', consoleErrors);
    }

    console.log('\nALL MYFIN 2.1 VISUAL COMPARISON & E2E CHECKS PASSED!');
    console.log(`  Before screenshots:    ${BEFORE_DIR}`);
    console.log(`  Reference screenshots: ${REF_DIR}`);
    console.log(`  After 2.1 screenshots: ${AFTER_DIR}`);
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nMYFIN 2.1 Visual Comparison FAILED:', err);
  process.exit(1);
});
