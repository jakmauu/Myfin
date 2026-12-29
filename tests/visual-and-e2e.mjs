import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCREENSHOT_DIR = path.join(ROOT, 'tests', 'screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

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

async function waitForHealth(baseUrl, timeoutMs = 15000) {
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

/**
 * Generates a clean synthetic Indonesian Kopi Kenangan receipt PNG using headless Chrome canvas
 * so Tesseract.js OCR is tested end-to-end on a real receipt image!
 */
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

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'myfin-e2e-'));
  const dbPath = path.join(tmpDir, 'e2e.db');
  const port = 4123;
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
    SESSION_SECRET: 'e2e-verification-secret-at-least-32-chars-long',
    MYFIN_SETUP_USERNAME: 'owner',
    MYFIN_SETUP_PASSWORD: 'MyfinVerify#2026',
  };

  console.log('1. Initializing isolated E2E SQLite database and seeding preview dataset...');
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

  console.log('2. Starting compiled MYFIN production server...');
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

    // Check PWA manifest and SW headers
    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    if (!manifestRes.ok) throw new Error('PWA manifest.webmanifest missing');
    const manifest = await manifestRes.json();
    console.log(`   PWA manifest OK: name="${manifest.name}", display="${manifest.display}"`);

    const swRes = await fetch(`${baseUrl}/sw.js`);
    if (!swRes.ok) throw new Error('PWA service worker sw.js missing');
    console.log('   PWA service worker sw.js OK');

    browser = await chromium.launch({ executablePath, headless: true });

    // Generate synthetic receipt image first
    const synthPage = await browser.newPage({ viewport: { width: 520, height: 600 } });
    const receiptPath = path.join(tmpDir, 'synthetic-receipt.png');
    await createSyntheticReceiptPng(synthPage, receiptPath);
    await synthPage.close();

    // Main iPhone 14 reference viewport: 390 x 844
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Login Page
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('input[name="username"]');
    await checkNoHorizontalOverflow(page, 'Login (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-login-390.png'), fullPage: true });

    // Sign in
    await page.fill('input[name="username"]', 'owner');
    await page.fill('input[name="password"]', 'MyfinVerify#2026');
    await page.click('button[type="submit"]');
    await page.waitForSelector('text=Total Balance');
    await page.waitForTimeout(500);

    // 2. Home Dashboard (capture clean 390x844 mobile viewport view)
    await checkNoHorizontalOverflow(page, 'Home (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-home-390.png'), fullPage: false });

    // 3. Add Transaction
    await page.click('button:has-text("Add Expense")');
    await page.waitForSelector('text=Add Transaction');
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'Add Transaction (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-add-transaction-390.png'), fullPage: true });

    // 4. Scan Receipt & Real OCR Review
    await page.goto(`${baseUrl}/scan`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Upload Screenshot');
    await checkNoHorizontalOverflow(page, 'Scan Receipt (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-scan-receipt-390.png'), fullPage: true });

    console.log('3. Running live client-side Tesseract.js OCR on synthetic Indonesian receipt...');
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(receiptPath);
    await page.waitForSelector('text=Review Transaction', { timeout: 60000 });
    await page.waitForTimeout(400);
    await checkNoHorizontalOverflow(page, 'OCR Review (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-ocr-review-390.png'), fullPage: true });

    // Confirm OCR transaction!
    const merchantVal = await page.inputValue('#ocr-merchant');
    console.log(`   OCR extracted merchant="${merchantVal}"`);
    await page.click('button:has-text("Confirm Transaction")');
    await page.waitForSelector('text=Total Balance', { timeout: 10000 });
    await page.waitForTimeout(300);

    // 5. Transaction History
    await page.goto(`${baseUrl}/transactions`, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1:has-text("History")');
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'History (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-history-390.png'), fullPage: false });

    // 6. Wallet Management
    await page.goto(`${baseUrl}/wallets`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Total Across All Wallets');
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'Wallets (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-wallets-390.png'), fullPage: false });

    // 7. Analytics
    await page.goto(`${baseUrl}/analytics`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Spending Breakdown');
    await page.waitForTimeout(600);
    await checkNoHorizontalOverflow(page, 'Analytics (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-analytics-390.png'), fullPage: false });

    // 8. Budget
    await page.goto(`${baseUrl}/budgets`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Total Expense Budget');
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'Budget (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-budget-390.png'), fullPage: false });

    // 9. Settings
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Database Backup & Restore');
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'Settings (390px)');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10-settings-390.png'), fullPage: true });

    // Toggle Light Theme & capture Home in Light Mode
    await page.click('button:has-text("Light")');
    await page.waitForTimeout(300);
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11-home-light-390.png'), fullPage: false });

    // Switch back to Dark Mode for remaining viewport tests
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'networkidle' });
    await page.click('button:has-text("Dark")');
    await page.waitForTimeout(250);

    // Responsive overflow audit across all 5 required viewports: 375, 390, 430, 768, 1440
    console.log('4. Auditing responsive layouts at 375px, 390px, 430px, 768px, and 1440px...');
    const viewports = [
      { width: 375, height: 667 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ];
    const routes = ['/', '/transactions', '/analytics', '/budgets', '/wallets', '/settings'];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const r of routes) {
        await page.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(150);
        await checkNoHorizontalOverflow(page, `${r} (${vp.width}x${vp.height})`);
      }
      if (vp.width === 1440) {
        await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, '12-home-desktop-1440.png'), fullPage: true });
      }
    }

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page errors:\n${pageErrors.join('\n')}`);
    }
    if (consoleErrors.length > 0) {
      console.warn('Console errors detected:', consoleErrors);
    }

    console.log(`\nALL VISUAL & E2E CHECKS PASSED! Screenshots saved in ${SCREENSHOT_DIR}`);
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nE2E Visual Test FAILED:', err);
  process.exit(1);
});
