# MYFIN Architecture & Design Decisions

## Overview
MYFIN is a single-user, self-hosted, mobile-first Progressive Web App (PWA) for personal finance tracking. It runs as a monolithic Node.js + Express + SQLite backend that also serves the compiled React + Vite PWA frontend in production (same-origin architecture).

## Workspace Structure
- `shared/`: Shared TypeScript types, IDR formatting utilities, timezone helpers, deterministic OCR receipt parser, and deterministic rule-based categorizer.
- `backend/`: Express REST API, SQLite database layer (`better-sqlite3`), migrations, authentication & CSRF middleware, business logic services, CLI tools (`migrate`, `setup-user`, `seed:dev`), and Vitest + Supertest automated tests.
- `frontend/`: React + TypeScript + Tailwind CSS + Recharts + Tesseract.js mobile-first PWA.
- `tests/`: End-to-end visual & functional verification scripts (Playwright).
- `docs/`: Progress tracker, architecture notes, deployment guide, and backup/recovery manual.
- `data/`: Persistent runtime SQLite database volume (git-ignored).

## Core Financial Invariants
1. **Integer Money**: All monetary amounts are stored strictly as signed/unsigned integer Indonesian Rupiah (`INTEGER`), never floating-point.
2. **Derived Wallet Balances**: Wallet balances are never mutated directly in a cached column. Every balance is computed atomically from:
   `opening_balance + SUM(income) - SUM(expense) + SUM(transfers_in) - SUM(transfers_out) + SUM(wallet_adjustments.delta)`
3. **Transfer Isolation**: Transfers decrease `wallet_id` and increase `destination_wallet_id`. Transfers are strictly excluded from income, expense, spending analytics, and budgets. Optional transfer fees are recorded atomically as separate `expense` transactions.
4. **Idempotency**: Transaction creation accepts an optional `idempotencyKey` (unique per user) to prevent accidental duplicate submissions on flaky mobile connections.
5. **Audit Trail**: Balance adjustments are stored in `wallet_adjustments` with previous balance, new balance, delta, timestamp, and reason. Archiving a wallet or category never deletes historical transactions.

## Security Model
- **Single-user password auth**: Created explicitly via `npm run setup-user`; zero hardcoded or default production credentials.
- **Password hashing**: `bcryptjs` (cost factor 12).
- **Server-side sessions**: Random 32-byte tokens; only SHA-256 hashes are stored in the SQLite `sessions` table. Delivered via `HttpOnly`, `SameSite=Lax`, and `Secure` (in HTTPS/production) cookies.
- **CSRF protection**: Session-bound random CSRF token sent in `X-CSRF-Token` header on all state-changing routes.
- **Privacy**: Local device-side OCR via Tesseract.js (no external AI/OCR calls). Service worker enforces `NetworkOnly` on `/api/*` so private financial data is never cached.
