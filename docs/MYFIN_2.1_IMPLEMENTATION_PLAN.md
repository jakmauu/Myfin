# MYFIN 2.1 — Insight & Planning Edition Implementation Plan

## 1. Existing Repository Audit
- **Monorepo Structure**: npm workspaces (`shared/`, `backend/`, `frontend/`), Node.js v22, TypeScript 5.7, Vite 6, React 19, Tailwind CSS v4, Express 4, Zod, Recharts, Tesseract.js, `vite-plugin-pwa`.
- **Database Layer**: `@libsql/client` (`backend/src/database/connection.ts`), supporting both local SQLite (`file:`) and remote Turso SQLite (`@libsql/client/web`) with `schema_migrations` version `1` (`001_initial_schema.ts`: `users`, `sessions`, `wallets`, `wallet_adjustments`, `categories`, `transactions`, `budgets`, `merchant_rules`).
- **Authentication**: Single-user `bcryptjs` password hashing, SHA-256 hashed server-side sessions in `sessions`, `HttpOnly` + `SameSite=Lax` + `Secure` cookies, session-bound `X-CSRF-Token`, rate-limited login, and one-time `MYFIN_SETUP_TOKEN` web bootstrap.
- **Deployment**: Vercel Multi-Service (`vercel.json`: Express `backend` at `/api/(.*)` + Vite PWA `frontend` at `/(.*)`) plus optional Docker/Caddy self-hosting.
- **Existing Features**:
  - Home dashboard, Transaction History, Add/Edit Transaction, Local Tesseract.js OCR Scanner & Review, Wallets & audited balance adjustments, Categories & Merchant Rules, Analytics Overview/Categories/Trends/Wallets, Monthly Budgets, CSV export, JSON backup/restore, Settings (dark/light theme, timezone, password change).

## 2. Differences Between Existing MYFIN and Approved MYFIN 2.1 Prototype
Reference source of truth: `docs/design/MYFIN_2.1_Insight_Planning_Full_Demo.html` (untouched).

| Area | Existing MYFIN 1.x | Approved MYFIN 2.1 Prototype |
| --- | --- | --- |
| Design system | Flat `#101815` / `#18251E` / `#20362B` cards, simple borders | Selective tactile 3D depth (70% flat / 25% soft tactile depth / 5% motion): elevated gradient hero card with subtle rings & bottom edge shadow, 3D pressed primary/quick buttons, inset progress meters, tactile segmented controls, rotated mint logo |
| Navigation | 4-item fixed bottom bar on mobile; simple sidebar on desktop | Mobile: floating rounded capsule dock with 5 slots (`Beranda`, `Riwayat`, central tactile `+` FAB, `Analitik`, `Budget`). Desktop: 220px sidebar with 3 sections (`Keuangan`, `Insight & rencana`, `Kelola`) + primary CTA + profile footer |
| Home Dashboard | Single column on both mobile & constrained desktop | Desktop `1.6fr / 1fr` grid (Hero + Quick Actions, Budget card, 7-day interactive bar chart, Wallets, 4-card `Insight & rencana` shortcuts, Recent Transactions). Mobile reordered cleanly with privacy balance toggle |
| Motion & Numbers | Static text numbers, basic modal | NumberFlow-inspired rolling-digit currency animation on value changes, swipe-down mobile bottom sheet handle, nav icon micro-bounce, reduced-motion toggle (`data-motion="reduce"`) |
| Analytics Subpages | Single Analytics page | Sub-navigation tabs: `Ringkasan` (Overview), `Kalender` (Spending Calendar Heatmap), `Pace` (Cumulative Spending Pace vs Linear Target), `Arus kas` (Money Flow Sankey), `Recap` (Monthly Wrapped) |
| Budget Subpages | Single Budget page | Sub-navigation tabs: `Budget` (Monthly Budget), `Goals` (Saving Goals), `Tagihan` (Upcoming Bills & Subscriptions) |
| Modals / Sheets | Separate routes for transaction form & scan | Native `<dialog>` bottom sheets with grab-handle swipe-to-dismiss for quick Add/Edit Transaction, Transaction Detail, Real OCR Scan & Review, Wallet/Category/Budget/Goal/Bill forms (while preserving existing routes cleanly!) |

## 3. Required Backend & Database Changes
### Database Migration `002_myfin_2_1_planning.ts` (Backward-Compatible)
- `saving_goals` (`id`, `user_id`, `name`, `target_amount`, `saved_amount`, `target_date`, `icon`, `color`, `created_at`, `updated_at`)
- `saving_goal_entries` (`id`, `user_id`, `goal_id`, `delta`, `previous_amount`, `new_amount`, `note`, `recorded_at`, `created_at`)
- `scheduled_bills` (`id`, `user_id`, `name`, `amount`, `due_date`, `frequency`, `wallet_id`, `category_id`, `icon`, `created_at`, `updated_at`)
- `bill_payments` (`id`, `user_id`, `bill_id`, `transaction_id`, `due_date`, `paid_date`, `amount`, `created_at`, `UNIQUE(bill_id, due_date)`, `FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE`)
- **Existing tables untouched**: `users`, `sessions`, `wallets`, `wallet_adjustments`, `categories`, `transactions`, `budgets`, `merchant_rules` remain 100% intact.

### New Backend Services & REST Endpoints
- `GET /api/analytics/calendar?period=YYYY-MM` — daily spending/income/transfer aggregation + relative intensity heatmap levels (0–4).
- `GET /api/analytics/pace?period=YYYY-MM` — cumulative daily spending vs linear monthly budget target.
- `GET /api/analytics/flow?period=YYYY-MM` — Sankey money flow totals (income, top categories, grouped others, surplus/deficit, transfers excluded).
- `GET /api/analytics/recap?period=YYYY-MM` — Monthly Wrapped deterministic metrics + equivalent-elapsed-days comparison for partial current month.
- `GET / POST / PATCH / DELETE /api/goals` + `POST /api/goals/:id/progress` — independent savings goal tracking with progress history (never deducts wallet balance).
- `GET / POST / PATCH / DELETE /api/bills` + `POST /api/bills/:id/pay` — scheduled payments with atomic payment transaction creation, cycle deduplication (`UNIQUE(bill_id, due_date)`), month-end clamping (e.g. 31st -> 28th/30th), and automatic rollback if payment transaction is deleted.
- Extend `DataService` JSON backup/restore to support v2 snapshots (`saving_goals`, `saving_goal_entries`, `scheduled_bills`, `bill_payments`) while remaining compatible with v1 backups.

## 4. Implementation Order
1. **Phase 0**: Branch `feat/myfin-2.1`, audit & capture baseline before/reference screenshots.
2. **Phase 1**: Shared types + DB migration `002` + backend services, routes, and comprehensive Vitest + Supertest tests.
3. **Phase 2**: Exact MYFIN 2.1 CSS design tokens, tactile components, `RollingAmount` (NumberFlow-inspired), swipeable bottom sheet `<dialog>`, `AppShell` (sidebar + floating mobile nav with central `+` FAB), top header, and global transaction/OCR modals.
4. **Phase 3**: Core pages (`HomePage`, `TransactionsPage`, `WalletsPage`, `CategoriesPage`, `SettingsPage`) matching prototype composition and wired to live APIs + real Tesseract.js OCR.
5. **Phase 4**: Insights pages (`AnalyticsPage`, `SpendingCalendarPage`, `SpendingPacePage`, `MoneyFlowPage`, `MonthlyRecapPage`) with subtabs.
6. **Phase 5**: Planning pages (`BudgetsPage`, `SavingGoalsPage`, `UpcomingBillsPage`) with subtabs, real CRUD, and atomic bill payment confirmation.
7. **Phase 6**: Automated unit/API tests, production build, and Playwright browser side-by-side visual comparison (reference HTML vs live MYFIN 2.1 across mobile 375/390/430px and desktop 768/1024/1440/1920px).

## 5. Regression Risks & Rollback Strategy
- **Risks**:
  1. Breaking existing wallet balance math or transfer exclusions -> mitigated by keeping `WalletService` / `TransactionService` invariants intact and verifying via automated tests.
  2. Breaking Vercel multi-service deployment or Turso compatibility -> mitigated by using `@libsql/client/web` compatible SQL DDL and testing `backend/src/app.ts` default export.
  3. Regressing real local Tesseract.js OCR -> mitigated by embedding real `preprocessReceiptImage` + `createWorker` inside the upgraded scan modal/page.
- **Rollback Strategy**:
  1. All work happens on git branch `feat/myfin-2.1`; `main` remains untouched until explicit user approval.
  2. Migration `002` is purely additive (new tables only) and never drops or mutates existing columns/rows.
  3. Users should download a JSON backup via **Settings → Download Full Backup** before deploying to production; rolling back is simply redeploying `main` (existing data stays completely intact).
