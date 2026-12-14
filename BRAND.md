# Fold — Brand Identity

## 1. Essence
- **Name:** **Fold**
- **Tagline:** *Your money, neatly folded.*
- **Category:** Offline-first personal budget tracker for Cards, Wallet, and E-Wallets with dynamic envelope allocations.

## 2. Voice & Tone
- **Calm & Grounded:** Quiet confidence, plain everyday language, zero finance-bro hype or technical jargon.
- **Reassuring:** Warnings (like dipping into a maintaining balance) inform gently without shaming or shouting.

## 3. Logo & Wordmark
- **Mark:** Minimalist **Folded Wallet Crest** (`src/components/ui/Logo.tsx`, `public/logo.svg`) — three layered origami planes in adaptive monochrome (`currentColor`), charcoal in Light mode and warm pearl in Dark mode.
- **Wordmark:** Title-case **Fold** in `Geist Variable` Semibold (`letter-spacing: -0.025em`).
- **Desktop App Icon:** Warm pearl Folded Wallet Crest centered on a matte graphite squircle (`src-tauri/app-icon.svg`).

## 4. Motion Signature — 1.8s Origami Unfold
1. Folded Wallet Crest pops in smoothly (`cubic-bezier(0.22, 1, 0.36, 1)`).
2. Large left-aligned solid **Fold** sweeps in while a larger hollow-stroke outline **Fold** drifts behind it with subtle parallax depth.
3. *"Your money, neatly folded."* rises softly underneath.
4. Launch veil lifts cleanly into the workspace (click/Esc skips immediately; honors `prefers-reduced-motion`).
