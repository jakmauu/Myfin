# MYFIN 2.1 — Insight & Planning Edition Progress Tracker

**Branch:** `feat/myfin-2.1` (production `main` untouched until explicit approval)  
**Approved Design Reference:** `docs/design/MYFIN_2.1_Insight_Planning_Full_Demo.html` (unmodified)  
**Last Updated:** 2026-12-30

---

## Phase Summary

| Phase | Scope | Status | Verification |
| --- | --- | --- | --- |
| Phase 0 | Existing app audit, implementation plan, branch `feat/myfin-2.1` | Completed | `docs/MYFIN_2.1_IMPLEMENTATION_PLAN.md` created |
| Phase 1 | Shared DTOs, DB migration `002`, Insights/Goals/Bills backend APIs, JSON backup/restore v2 | Completed | `shared` 11/11 tests + `backend` 7/7 suites PASS |
| Phase 2 | MYFIN 2.1 tactile CSS design tokens (dark & light), `RollingAmount`, `AppShell` (desktop 224px sidebar + 5-slot mobile capsule nav + central FAB), `HomePage` | Completed | Built cleanly; verified at 375–1920px |
| Phase 3 | Insights pages (`SpendingCalendarPage`, `SpendingPacePage`, `MoneyFlowPage`, `MonthlyRecapPage`) | Completed | Real DB-backed; side-by-side verified against reference HTML |
| Phase 4 | Planning pages (`SavingGoalsPage`, `UpcomingBillsPage`) with atomic bill payment & independent goal records | Completed | Interactive E2E + unit/integration tests PASS |
| Phase 5 | Upgraded existing pages (`AnalyticsPage`, `BudgetsPage`, `TransactionsPage`, `WalletsPage`, `WalletDetailPage`, `CategoriesPage`, `SettingsPage`, `ScanReceiptPage` with `.mf-laser`, `TransactionFormPage`, `LoginPage`) | Completed | Real Tesseract.js OCR preserved & verified (97% confidence) |
| Phase 6 | Full build, automated tests, 15-screen side-by-side visual comparison, 7-viewport overflow audit, polish fixes | Completed | Zero overflow (375, 390, 430, 768, 1024, 1440, 1920px); zero uncaught page errors |

---

## Completed Features

### Insights (Deterministic — No AI/LLM)
- **Spending Calendar (`/analytics/calendar`)**: Mon–Sun monthly heatmap with relative 5-level mint green scale, disabled future dates, current-day indicator, daily transaction drill-down (income/expense/transfer), and quick transaction entry prefilled with the selected date.
- **Spending Pace (`/analytics/pace`)**: Cumulative actual expense SVG area curve vs linear budget target, remaining budget, elapsed-month % vs budget-consumed %, difference from linear target, historical month navigation, and missing-budget / overspending / partial-month handling.
- **Money Flow (`/analytics/flow`)**: Sankey-style curved Bezier ribbon visualization showing income (plus funding gap if expenses exceed income) flowing into top 4 categories, grouped `Kategori lain`, and `Surplus`. Strictly excludes internal wallet transfers and preserves financial totals.
- **Monthly Recap / Wrapped (`/analytics/recap`)**: Expressive Monthly Wrapped cover card, 2×2 stat grid, deterministic period-over-period comparison (comparing partial current months against the equivalent elapsed days of the prior month), largest expense highlight, and downloadable monthly CSV report.

### Planning (Database-Backed via Migration `002`)
- **Saving Goals (`/budgets/goals`)**: Full CRUD + add/subtract progress recording + audit entry history (`saving_goals`, `saving_goal_entries`). Strictly isolated from wallet balances — recording goal progress never alters wallet balances or counts as an expense.
- **Upcoming Bills (`/budgets/bills`)**: Full CRUD for one-time, weekly, and monthly scheduled payments (`scheduled_bills`, `bill_payments`). Unpaid bills are never counted as expenses. Confirming payment requires explicit confirmation, creates exactly one expense transaction atomically, prevents duplicates via `UNIQUE(bill_id, due_date)` + idempotency key, advances recurring schedules with month-end clamping (e.g., Jan 31 → Feb 28 → Mar 31), and rolls back the cycle cleanly if the linked expense transaction is deleted (`ON DELETE CASCADE`).

### Design System & Motion
- Exact MYFIN 2.1 dark & light palettes (`#101815`, `#121D17`, `#18251E`, `#20352A`, `#B9EDC8`, etc.) and selective tactile 3D shadows on hero cards, primary buttons, meters, subtabs, wallet cards, and mobile FAB.
- `RollingAmount` component (NumberFlow-inspired rolling-digit transition) for Total Balance, Monthly Income/Expense, Budget usage, and Saving Goals — animates only when numeric values change, preserves full accessible `aria-label`, and respects reduced motion + balance masking.
- Swipe-down-from-handle dismissal on mobile bottom sheets (`<= 480px`), laser scan beam during live local Tesseract.js OCR processing, and in-app Reduced Motion + Balance Visibility controls in Settings.

---

## Automated Verification Results

1. **Production Build (`npm.cmd run build`)**: PASS
   - `@myfin/shared` TypeScript build: PASS
   - `@myfin/backend` TypeScript build: PASS
   - `@myfin/frontend` TypeScript + Vite + PWA (`dist/sw.js`, `dist/manifest.webmanifest`): PASS
2. **Automated Test Suite (`npm.cmd test`)**: PASS
   - `@myfin/shared`: **11 / 11 tests passed** (currency, timezone, OCR parsing, rule-based categorization)
   - `@myfin/backend`: **7 / 7 integration suites passed** (auth/CSRF/setup token, canonical finance scenario, transfers/fees/idempotency/archived wallets, budgets/CSV safety/JSON backup & restore/restart persistence, MYFIN 2.1 Insights math & Sankey conservation, Saving Goals wallet isolation, Scheduled Bills atomic payment/month-end clamping/duplicate prevention/delete rollback)
3. **Browser Visual Comparison & E2E (`node tests/visual-compare-2.1.mjs`)**: PASS
   - PWA `manifest.webmanifest` (`display: "standalone"`) and `sw.js` verified.
   - Real local Tesseract.js OCR tested end-to-end on a synthetic Indonesian receipt (`Rp45.000`, 97% confidence) and confirmed into SQLite.
   - Interactive Saving Goal progress update and Upcoming Bill payment verified end-to-end.
   - Horizontal overflow audit passed across all **7 viewports**: `375px`, `390px`, `430px`, `768px`, `1024px`, `1440px`, `1920px` on all 13 primary/sub routes.
   - Zero uncaught page errors.

### Visual Discrepancies Found & Fixed During Side-by-Side Inspection
1. **Wallets Hero on 390px mobile**: Total balance wrapped vertically next to the `Transfer` + `Tambah dompet` buttons → fixed by stacking the hero header (`flex-col sm:flex-row`) on mobile.
2. **Settings Theme Toggle on 390px mobile**: `Gelap | Terang` segmented control clipped slightly on the right → fixed with `flex-wrap` and `shrink-0` padding adjustments.
3. **Upcoming Bills Row Subtitle on 390px mobile**: Long date + wallet suffix truncated (`1 Jan 20...`) → tightened button width and matched reference subtitle format (`Bulanan · 1 Jan 2027`) and heading weight.

### Screenshot Archives
- Before (MYFIN 1.0): `tests/screenshots/before-2.1/`
- Approved Reference HTML: `tests/screenshots/reference-2.1/`
- Implemented MYFIN 2.1: `tests/screenshots/after-2.1/`

---

## Known Limitations & Honest Verification Notes

1. **Physical iPhone Safari Testing**: All mobile verification (`375px`, `390px`, `430px`) was conducted using headless Chromium mobile emulation via Playwright. Physical iPhone Safari behaviors (iOS virtual keyboard viewport resize, hardware safe-area insets on notched/Dynamic Island devices, and Add to Home Screen standalone launch) still require quick manual verification on an actual iPhone after deployment.
2. **OCR Extraction Accuracy on Real Photos**: Client-side Tesseract.js OCR was verified on a synthetic Indonesian receipt PNG; crumpled, low-light, or skewed physical paper receipts may still require manual correction on the Review screen (which is supported without restarting).
3. **Production Deployment Pending Approval**: All changes live on git branch `feat/myfin-2.1`. Neither `main` nor the live Vercel/Turso production environment has been modified.

---

## Backup, Production Migration & Rollback Plan

### Before Deploying to Production (Vercel + Turso)
1. Sign in to the current production MYFIN app (`https://myfin-qnxo.vercel.app`) → **Settings** → **Download Full Backup** (`.json` snapshot) and save it securely offline.
2. Merge `feat/myfin-2.1` into `main` and push when ready:
   ```bash
   git checkout main
   git merge feat/myfin-2.1
   git push origin main
   ```
3. On first request after Vercel deploys, `runMigrations` automatically executes backward-compatible migration `002_myfin_2_1_planning` on Turso, creating only the 4 additive tables (`saving_goals`, `saving_goal_entries`, `scheduled_bills`, `bill_payments`). Existing `users`, `wallets`, `categories`, `transactions`, `budgets`, `merchant_rules`, and `sessions` rows are never altered or deleted.

### Rollback Strategy
1. **Application Rollback**: Use Vercel Dashboard → **Deployments** → **Instant Rollback** to the previous `main` commit (`c8968e9`), or `git revert` the merge commit on `main`.
2. **Database Compatibility**: Because migration `002` is purely additive, MYFIN 1.0 continues operating safely even if the 4 new tables exist in Turso. If a full database rollback is ever needed, restore the pre-upgrade `.json` backup via **Settings → Restore from Backup**.
