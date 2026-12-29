# MYFIN — Minimalist Personal Finance PWA

**Understand where your money goes, with minimal effort.**

MYFIN is a private, single-user, mobile-first Progressive Web App (PWA) designed for iPhone Safari (Add to Home Screen) and desktop browsers. It runs locally or on your own server with SQLite storage and 100% on-device OCR (Tesseract.js) — no external AI APIs, no bank credential sharing, and no cloud databases.

## Key Features
- **Home Dashboard**: Total balance across wallets, monthly income & expenses, quick Add Expense & Scan Receipt actions, 7-day spending chart, wallet overview, and recent transactions.
- **Complete Transaction Engine**: Income, Expense, and Wallet Transfers (transfers never inflate income/expense metrics; optional transfer fees recorded atomically as separate expenses), idempotency protection, full edit/delete recalculation.
- **Local Receipt & Screenshot OCR**: On-device Tesseract.js (`ind+eng`) with dark-mode screenshot auto-inversion, Indonesian Rupiah parsing (Livin' by Mandiri, QRIS, GoPay, ShopeePay, DANA, physical receipts), ambiguity highlighting, and mandatory human review before saving.
- **Deterministic Auto-Categorization**: Priority rule engine (`confirmed` → `exact` → `keyword` → `uncategorized`) with editable merchant rules.
- **Analytics & Monthly Budgets**: Category donut chart, daily/weekly/monthly Income vs Expenses trend, deterministic spending insights, and overall + per-category monthly budgets with segmented progress indicators.
- **Security & Data Ownership**: Single-user bcrypt auth, HTTP-only SameSite cookies, session-bound CSRF protection, rate limiting, formula-safe CSV export, and online SQLite backup & validated restore.

## Quick Start (Local Development)

### 1. Install Dependencies
```bash
npm install
```

### 2. Initialize Database
```bash
npm run migrate
```

### 3. Create Your Initial Personal Account
```bash
npm run setup-user
```
*(Optional, development only: run `npm run seed:dev` to populate sample wallets/transactions for local preview. This script refuses to run in production.)*

### 4. Start Backend and Frontend
Run both concurrently:
```bash
npm run dev
```
Or in separate terminals:
```bash
npm run dev:backend
npm run dev:frontend
```
- Frontend dev URL: `http://localhost:5173`
- Backend API URL: `http://localhost:4000`

### 5. Run Automated Tests
```bash
npm test
```

## Production Build & Docker Deployment
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full Docker Compose, HTTPS (Caddy), Tailscale private network deployment, and iPhone installation instructions.

See [docs/BACKUP_RECOVERY.md](docs/BACKUP_RECOVERY.md) for safe backup and restoration procedures.

## Installing on iPhone
1. Open your HTTPS MYFIN URL in **Safari**.
2. Log in with your configured account.
3. Tap the **Share** button.
4. Choose **Add to Home Screen**.
5. Launch **MYFIN** from your Home Screen.
