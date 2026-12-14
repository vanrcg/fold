<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg" />
    <img alt="Fold — Your money, neatly folded." src="./assets/banner-dark.svg" width="100%" />
  </picture>

  <br />
  <br />

  <p>
    <a href="https://github.com/vanrcg/fold/releases">
      <img src="https://img.shields.io/badge/release-v1.0.0-5B7CFA?style=flat-square" alt="Release v1.0.0" />
    </a>
    <img src="https://img.shields.io/badge/installer-2.40%20MiB-268C64?style=flat-square" alt="Installer 2.40 MiB" />
    <img src="https://img.shields.io/badge/offline-100%25%20local%20SQLite-1B1D21?style=flat-square" alt="100% Offline SQLite" />
    <img src="https://img.shields.io/badge/stack-Tauri%20v2%20%C2%B7%20React%2019%20%C2%B7%20Rust-1B1D21?style=flat-square" alt="Tauri v2 React 19 Rust" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-636978?style=flat-square" alt="MIT License" />
    </a>
  </p>

  <p>
    <strong>A calm, offline-first desktop budget tracker for Cards, Wallet, and E-Wallets—with maintaining balance protection and dynamic category envelopes.</strong>
  </p>

  <p>
    <a href="https://github.com/vanrcg/fold/releases">Download for Windows</a> ·
    <a href="#why-choose-fold">Why Fold</a> ·
    <a href="#features">Features</a> ·
    <a href="#how-dynamic-envelopes-work">How It Works</a> ·
    <a href="#development">Build from Source</a>
  </p>
</div>

---

## Why Choose Fold

Most budgeting apps force you into monthly subscriptions, cloud accounts, bank credential scraping, or rigid spreadsheets that don't reflect how you actually hold money across **debit cards, physical cash, and e-wallets**.

| | **Fold** | Typical Cloud Budget Apps |
|---|---|---|
| **Privacy & Network** | **100% offline** (`connect-src 'none'`), zero telemetry | Cloud-hosted, trackers, bank login aggregation |
| **Footprint** | **2.40 MiB** native Windows installer (Tauri + Rust) | 150+ MiB Electron apps or heavy browser tabs |
| **Maintaining Balance** | Built-in **reserve guard** (`Spendable = Total - Maintaining`) | Treated as spendable cash—easy to dip below bank minimums |
| **Dynamic Envelopes** | Per-account `%` auto-splits + **1-click Rebalance** | Global static budgets disconnected from real accounts |
| **Math Precision** | **Integer minor units** (centavos) — zero float drift | Floating-point rounding errors |
| **Cost** | **Free & open-source (MIT)** forever | $8–$15/month subscriptions |

---

## Features

### 1. Visual Cards, Wallet & E-Wallets
- Organize accounts cleanly into **Cards**, **Wallet** (cash), and **E-Wallets** (GCash, Maya, etc.).
- Satin card previews (`1.586:1` physical ratio) with **5 matte finishes** (*Midnight, Eucalyptus, Slate Blue, Merlot, Warm Sand*) and selectable **Visa / Mastercard / Plain** indicators.
- Archive old accounts without losing historical records, or permanently delete archived entries.

### 2. Maintaining Balance Guard
- Assign a **maintaining balance** to any card (or optional buffer on wallets/e-wallets).
- Fold automatically separates your **Spendable Balance** from your **Reserved Maintaining Balance**.
- Recording an expense or transfer that dips below your maintaining balance triggers a clear deficit warning requiring explicit confirmation before proceeding.

### 3. Dynamic Budget Envelopes & 1-Click Rebalance
- Split each account's spendable balance across custom categories using **target percentages** (live `100%` cap validation + `Unallocated` remainder tracking).
- **Deposits / Income** auto-split across your envelopes by target `%` (with options to route 100% to a single envelope or Unallocated).
- **Expenses** deduct strictly from the chosen category envelope.
- **1-Click Rebalance** shows a live `Current -> New` diff preview before redistributing spendable funds back to target `%`.

### 4. Transfers & Atomic Transaction Ledger
- Move funds between accounts (e.g., Card -> Wallet ATM withdrawal, Card -> E-Wallet cash-in): pull from a source envelope and auto-split into the destination's target `%`.
- Search and filter by type, account, or category; edit notes/dates inline; or delete any transaction with **exact atomic balance & envelope rollback** (zero split-drift).

### 5. Rolling Analytics, Recurring Schedules & Local Backups
- **Analytics:** Monthly & Weekly cashflow trends, spending-by-category donut breakdown, savings rate, and per-account allocation utilization—rendered with lightweight zero-dependency SVG charts.
- **Recurring Bills & Income:** Schedule weekly, bi-weekly, or monthly templates with gentle Overview due reminders and **1-click "Post now"** (never posts silently without your tap).
- **Portable Data:** Full JSON backup & restore, plus 1-click CSV export for Excel / Google Sheets.
- **Crafted Feel:** Adaptive Light & Dark modes, bundled offline `Geist` typography with `tabular-nums`, Apple-calm Framer Motion springs, and native desktop hardening.

---

## How Dynamic Envelopes Work

```mermaid
flowchart LR
  A["Account Total Balance"] --> B["Maintaining Balance (Locked Reserve)"]
  A --> C["Spendable Balance (Total - Maintaining)"]
  C --> D["Category Envelope A (Target %)"]
  C --> E["Category Envelope B (Target %)"]
  C --> F["Unallocated Remainder"]
  G["New Income / Transfer In"] -. "Auto-split by Target %" .-> D
  G -. "Auto-split by Target %" .-> E
  H["Expense"] -. "Deducts from chosen envelope" .-> D
```

---

## Security & Offline Architecture

- **Zero-Network CSP:** Enforces `default-src 'self'` and `connect-src 'none'` in [`src-tauri/tauri.conf.json`](./src-tauri/tauri.conf.json)—the app cannot phone home.
- **Local SQLite (`fold.db`):** Automated schema migrations (`v1`–`v4`) with foreign keys enabled.
- **Least-Privilege Capabilities:** Grants only `core:default` and local SQLite `sql:*` permissions in [`src-tauri/capabilities/default.json`](./src-tauri/capabilities/default.json).
- **Bundled Offline Assets:** Fonts (`@fontsource-variable/geist`) and icons (`lucide-react`) ship inside the binary with zero external CDN requests.

---

## Installation

### Download Prebuilt Installer (Windows x64)
1. Grab the latest `Fold_1.0.0_x64-setup.exe` (`2.40 MiB`) from [GitHub Releases](https://github.com/vanrcg/fold/releases).
2. Run the installer—installs per-user with **no admin UAC prompt required**.

### Development & Build from Source

**Prerequisites:** [Node.js 20+](https://nodejs.org/), [pnpm](https://pnpm.io/), and [Rust](https://rustup.rs/).

```bash
git clone https://github.com/vanrcg/fold.git
cd fold
pnpm install

# Run financial math unit tests (Vitest)
pnpm test

# Launch desktop app in dev mode
pnpm tauri dev

# Build optimized Windows NSIS installer
pnpm tauri build
```

---

## Documentation & Notices

- [BRAND.md](./BRAND.md) — Brand identity, wordmark, and Origami Unfold motion spec
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Soft premium Bento palette, tokens, and typography
- [ROADMAP.md](./ROADMAP.md) — Completed v1.0 development phases
- [PRIVACY.md](./PRIVACY.md) · [SECURITY.md](./SECURITY.md) · [LICENSE](./LICENSE) (MIT)

> **Disclaimer:** Fold is an offline personal budgeting utility and does not provide financial, accounting, or tax advice. Card network emblems (Visa, Mastercard) and institution names are used solely for personal visual organization; Fold is not affiliated with or endorsed by Visa Inc., Mastercard International Inc., or any bank or e-wallet provider.
