# Privacy Policy — Fold

**Effective Date:** 2026-12-14

Fold is designed from the ground up as a **100% offline desktop application**.

## 1. Data Collection
- Fold **does not** collect, transmit, sell, or share any personal or financial data.
- Fold includes **zero** analytics, crash reporters, telemetry SDKs, or third-party tracking scripts.
- All typography assets are bundled locally—no external font or CDN requests are made at runtime.

## 2. Local Storage
- All accounts, categories, budget allocations, transactions, recurring schedules, and settings are stored exclusively in a local SQLite database (`fold.db`) inside your operating system's standard application data directory.
- You have full control over your data at all times via **Settings → Backup & Export** (JSON backup/restore and CSV export).

## 3. Network Isolation
- Fold enforces a strict Content Security Policy (`connect-src 'none'`) that blocks outbound network connections from the application webview.
