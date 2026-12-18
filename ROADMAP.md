# Fold — Development Roadmap

> Looking for the Android port plan? See [ANDROID_ROADMAP.md](./ANDROID_ROADMAP.md).

## 1. Architecture & Tech Stack
- **Platform:** Offline-first Desktop Application
- **Framework:** Tauri (Rust core) + React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons
- **Database:** Local SQLite (`tauri-plugin-sql` with Rust startup migrations)
- **Testing:** Vitest
- **Default Currency:** PHP (`₱`), configurable in Settings

---

## 2. Core Domain Model
- **Accounts** (`Cards`, `Wallet`, `E-Wallets`):
  - `total_balance`: Actual current balance (integer centavos).
  - `maintaining_balance`: Reserved minimum (primarily for Cards, optional on Wallet/E-Wallets; default `0`).
  - `spendable_balance`: `total_balance - maintaining_balance`.
  - Visual metadata: custom color/gradient, icon, card-style preview (for Cards).
- **Dynamic Budget Allocations (Target % + Envelope Deduction):**
  - Each account has category envelopes with a `target_percent` (sum `<= 100%`; any remainder is `Unallocated`) and an `allocated_amount`.
  - **Deposits / Income:** Auto-split `amount` into the account's envelopes using `target_percent` (rounding remainder to `Unallocated` if sum `< 100%`, or largest-remainder target if sum `== 100%`).
  - **Expenses:** Deduct `amount` from the selected account and its specific category envelope.
  - **Maintaining Balance Guard:** If an expense drops `total_balance < maintaining_balance`, show a warning requiring explicit override.
  - **1-Click Rebalance:** Redistributes the account's current `spendable_balance` across envelopes to match `target_percent`.
- **Transfers (Account-to-Account):**
  - Pulls from a chosen category envelope on the source account.
  - Auto-splits into the destination account's `target_percent` envelopes (with an option to target a single specific envelope).
- **Rolling Envelopes:** Envelope balances carry over indefinitely; analytics aggregate spending by week/month.

---

## 3. Phased Development Plan

### Phase 1: Project Scaffolding & Local Database
- [x] Initialize Tauri + React + TypeScript + Tailwind CSS v4 project structure (`pnpm`).
- [x] Set up SQLite database, connection layer, and schema migrations (empty initial categories; default `PHP` / `system` settings):
  - `accounts` (id, name, type [`card` | `wallet` | `e_wallet`], total_balance, maintaining_balance, visual_color, visual_icon, issuer, is_archived, created_at, updated_at)
  - `categories` (id, name, icon, color, created_at)
  - `account_allocations` (id, account_id, category_id, target_percent, allocated_amount, updated_at)
  - `transactions` (id, type [`income` | `expense` | `transfer`], account_id, to_account_id, category_id, to_category_id, amount, note, occurred_at, created_at)
  - `settings` (key, value)
- [x] Implement core pure-TypeScript financial math engine + Vitest unit tests (integer centavos, spendable calculation, % auto-split, rounding remainder handling, maintaining-balance check, rebalance).

### Phase 1.5: Design System & Visual Primitives
- [x] Document 3-layer token architecture, typography, and component specs in `DESIGN_SYSTEM.md`.
- [x] Implement Light/Dark CSS tokens (`src/styles/tokens.css`), offline bundled `Inter` + `JetBrains Mono` fonts, and `theme.ts`.
- [x] Build lean UI primitives (`Button`, `Card`, `Badge`, `Input`, `Modal`, `EnvelopeBar`), financial visuals (`VisualCard` with selectable Visa/Mastercard/None, `AccountTile`), and collapsible `AppShell`.
- [x] Wire interactive Styleguide Preview in `App.tsx` for live Light/Dark inspection.

### Phase 2: Accounts & Visual Cards / Wallets / E-Wallets
- [x] Dashboard overview: Total Net Worth, Total Spendable, Total Reserved (Maintaining), grouped by **Cards**, **Wallet**, and **E-Wallets**.
- [x] Visual Card / Wallet / E-Wallet components (custom colors, icons, card-style previews showing Total vs. Maintaining vs. Spendable).
- [x] CRUD flows for adding/editing/archiving accounts and setting maintaining balances.

### Phase 3: Dynamic Budget Allocation Engine
- [x] Per-account allocation editor: assign categories and `target_percent` sliders/inputs (live `100%` cap validation + `Unallocated` indicator).
- [x] Envelope breakdown view on each account card/detail page.
- [x] **1-Click Rebalance** action with preview diff before applying.

### Phase 4: Transactions & Transfers
- [x] **Expense Modal:** Select Account -> Select Category Envelope -> Amount & Note -> Maintaining balance warning/override if triggered.
- [x] **Income / Top-Up Modal:** Select Account -> Auto-split preview by `target_percent` (or manual override).
- [x] **Transfer Modal:** Source Account + Source Envelope -> Destination Account -> Auto-split by destination `target_percent` or single target envelope.
- [x] Transaction ledger with search, filter by account/category/type/date, and edit/delete (with atomic balance & envelope rollback).

### Phase 5: Analytics, Backup & Recurring Transactions
- [x] **Monthly & Weekly Analytics:** Spending by category, cashflow trends, and per-account utilization charts.
- [x] **Backup & Export:** Full SQLite/JSON backup & restore + CSV transaction export.
- [x] **Recurring Transactions:** Scheduled bills & income templates with due-date reminders and 1-click posting on app launch.
- [x] **Settings:** Currency selector (default `₱`), category management, and light/dark theme.
