# Fold — Design System (Soft Premium Bento)

## 1. Visual Philosophy
- **Gentle on the Eyes (Copilot Money / Apple Wallet feel):** Low-glare graphite (`#131416` / `#1B1D21` + warm pearl `#ECECE9`) in Dark and airy cloud (`#F4F5F7` / `#FFFFFF` + `#1C1E21`) in Light—zero stark `#000`/`#FFF` contrast glare.
- **Soft Depth & Motion:** Generous `20px` rounded surfaces, whisper-soft borders (`rgba(..., 0.055)`), diffused multi-layer ambient shadows, pill actions, and smooth spring-like easing (`cubic-bezier(0.22, 1, 0.36, 1)`).
- **Calm Accent & Semantics:** Soft **Slate-Indigo** (`#5B7CFA` / `#4B6BF5`) primary accent paired with soft **Sage** (spendable/income), **Coral** (expense/overspent), **Amber** (maintaining reserve), and **Sky** (transfers).

## 2. Offline Typography
- **Single Warm Sans Family:** `Geist Variable` (`@fontsource-variable/geist`) for both UI and currency figures (using `font-variant-numeric: tabular-nums` via `.font-money` so columns align without cold monospace).
- **Sentence-Case Labels:** Calm, human labels everywhere—no shouting ALL-CAPS micro-labels.

## 3. Layout Architecture — Vault Split-Stage Bento
- **Left (7 cols):** Net Worth masthead with soft Spendable/Reserved pills → open Cards gallery (satin matte finishes: **Midnight**, **Eucalyptus**, **Slate Blue**, **Merlot**, **Warm Sand** + selectable **Visa** / **Mastercard** / **Plain**) → Wallet & E-Wallets tiles.
- **Right (5 cols):** Sticky Account Focus Inspector synced to whichever Card, Wallet, or E-Wallet is selected, with soft `8px` dynamic budget allocation bars, segmented card style switcher, and 1-click Rebalance.
