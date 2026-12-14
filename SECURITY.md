# Security Policy — Fold

## Security Posture
- **Offline-First Architecture:** All financial records live locally in SQLite (`fold.db`). No cloud accounts, API tokens, or remote sync servers are used.
- **Strict Content Security Policy (CSP):** `src-tauri/tauri.conf.json` enforces `default-src 'self'` and `connect-src 'none'` to prevent unauthorized network exfiltration and script injection.
- **Least-Privilege Tauri Capabilities:** `src-tauri/capabilities/default.json` grants only `core:default` and local SQLite `sql:*` permissions—no filesystem wildcard, shell execution, or external opener permissions are enabled.
- **Integer Minor-Unit Precision:** All monetary amounts are stored and computed in integer minor units (centavos/cents) to avoid IEEE-754 floating-point drift.

## Reporting a Vulnerability
If you discover a security vulnerability in Fold, please open a private security advisory on the repository (or contact the maintainer directly) rather than filing a public issue with exploit details.
