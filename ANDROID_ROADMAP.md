# Fold — Android Port Development Roadmap

> Companion to [ROADMAP.md](./ROADMAP.md). Tracks the port of Fold to Android using **Tauri v2 Mobile** inside this same repository.

## 1. Architecture & Target Constraints
- **Strategy:** Single-repo Tauri v2 Mobile (`tauri android init`) sharing 100% of the React 19 UI, TypeScript financial math engine (`src/lib/finance.ts`), SQLite schema/migrations (`src-tauri/src/migrations.rs`), and `tauri-plugin-sql`.
- **Existing Mobile Readiness:**
  - `src-tauri/Cargo.toml` already builds `fold_lib` as `["staticlib", "cdylib", "rlib"]` with `tauri = "2"` and `tauri-plugin-sql = "2"`.
  - `src-tauri/src/lib.rs` already exposes `#[cfg_attr(mobile, tauri::mobile_entry_point)]`.
  - Only two `@tauri-apps/*` imports exist in `src/` (`@tauri-apps/plugin-sql` in `src/lib/db.ts`, `@tauri-apps/api/window` in `src/main.tsx`).
- **Minimum Target:** Android 8.0+ (API 26+) / `arm64-v8a` (plus optional universal APK).
- **Offline-First Guarantee:** Keep strict local SQLite storage and `connect-src 'none'` CSP for MVP; no mandatory cloud backend.
- **Distribution:** Signed APK + `SHA256SUMS.txt` published on GitHub Releases alongside the Windows NSIS installer; Play Store AAB deferred to a later phase.

---

## 2. Phased Development Plan

### Phase A0: Android Toolchain & Tauri Mobile Bootstrap
- [ ] Install and verify Android build prerequisites: JDK 17+, Android Studio / SDK Command-line Tools, Android NDK (`NDK_HOME`), `JAVA_HOME`, `ANDROID_HOME`, and Rust Android targets (`aarch64-linux-android`, `armv7-linux-androideabi`, `x86_64-linux-android`).
- [ ] Run `pnpm tauri android init` to generate `src-tauri/gen/android/` (Gradle project, `AndroidManifest.xml`, Kotlin activity, app icons).
- [ ] Configure `src-tauri/tauri.conf.json` and `src-tauri/gen/android/` app metadata (`com.fold.budget`, app label `Fold`, adaptive launcher icons from `src-tauri/icons/`, splash screen background matching system theme).
- [ ] Guard desktop-only runtime code in `src/main.tsx` (`getCurrentWindow()`, `F11` fullscreen shortcut, desktop `Ctrl/Cmd` key traps) behind a platform check so Android WebView throws zero runtime errors.
- [ ] Smoke-test `pnpm tauri android dev` on an Android emulator and physical USB device; confirm `sqlite:fold.db`, migrations, WAL mode, and `LaunchSplash` run cleanly on Android.

### Phase A1: Mobile Shell, Navigation & Safe Areas
- [ ] Enable edge-to-edge layout and CSS safe-area insets (`viewport-fit=cover`, `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`) in `index.html` and `src/App.css`.
- [ ] Make `src/components/layout/AppShell.tsx` responsive:
  - Keep the fixed collapsible left sidebar (`216px` / `70px`) + desktop topbar on `md:` and wider screens.
  - Switch `< md` screens to a fixed bottom tab bar (4–5 primary tabs: **Overview**, **Accounts**, **Budgets**, **Transactions**, plus **Analytics / Settings** via compact tab or More sheet).
  - Replace the 3 desktop topbar action buttons (`Transfer`, `Income`, `Expense`) on `< md` with a floating `+` quick-action button (FAB) that opens a quick-action picker sheet.
  - Ensure all interactive targets meet `>= 44x44px` touch-target sizing and remove hover-only affordances.
- [ ] Upgrade `src/components/ui/Modal.tsx` to render as a swipe-dismissible / bottom-anchored sheet on `< md` viewports while keeping centered dialogs on desktop, with proper keyboard-avoidance (`dvh` / scroll padding) when soft keyboard opens.
- [ ] Wire Android hardware/gesture **Back** button handling: close open modals/sheets first, return to `overview` from secondary tabs, and confirm/minimize on double-back from root.

### Phase A2: Mobile View & Form Ergonomics
- [ ] **Overview (`VaultOverview.tsx`):** Stack the 2-column layout cleanly on mobile; convert the desktop sticky right-hand Account Allocation Inspector into an expandable inline panel or slide-up detail sheet when tapping an account card.
- [ ] **Accounts (`AccountsView.tsx` & `AccountFormModal.tsx`):** Ensure `VisualCard` and `AccountTile` scale cleanly on 360px–430px widths without horizontal overflow; use `inputMode="decimal"` for numeric balance inputs.
- [ ] **Budgets (`BudgetsView.tsx` & `AllocationEditorModal.tsx` & `RebalanceModal.tsx`):** Optimize percentage sliders and numeric inputs for thumb use; keep live `100%` cap bar pinned at top/bottom of the sheet while scrolling categories.
- [ ] **Transactions (`TransactionsView.tsx` & `TransactionModal.tsx`):** Stack filter chips horizontally with smooth scroll (`overflow-x-auto`), ensure transaction rows stay scannable on narrow screens, and use mobile-friendly amount (`inputMode="decimal"`) and date inputs.
- [ ] **Analytics (`AnalyticsView.tsx`):** Make SVG/donut and bar charts responsive to container width with tap-friendly tooltips/legends.
- [ ] **Settings (`SettingsView.tsx`):** Stack backup/restore, category management, recurring bills, and theme controls cleanly for single-column touch layouts.

### Phase A3: Native Android Backup, Export & File Handling
- [ ] Replace WebView-unreliable `Blob` + `<a download>` in `src/lib/export.ts` on Android with native Android Storage Access Framework (SAF) / Share Sheet integration (e.g., `tauri-plugin-fs` + `tauri-plugin-dialog` or a lightweight Rust/Kotlin share/save command) so **JSON full backup** and **CSV export** save cleanly to user-chosen folders or share targets.
- [ ] Verify JSON backup restore (`<input type="file" accept=".json">` or native file picker) works reliably across Android 10–15 scoped storage permissions without requiring `MANAGE_EXTERNAL_STORAGE`.
- [ ] Test round-trip backup portability: export JSON on Windows Desktop → transfer to Android → restore on Android → export on Android → restore on Windows Desktop (verify exact integer centavos, envelopes, recurring items, and settings).

### Phase A4: Release Signing, Packaging & Distribution (MVP Ship)
- [ ] Generate and securely store an Android release keystore (`.jks`, outside git; documented in local release checklist).
- [ ] Configure Gradle signing (`key.properties` / env vars) and ProGuard/R8 shrinking in `src-tauri/gen/android/app/build.gradle.kts`.
- [ ] Build signed release APK via `pnpm tauri android build --apk` (targeting `aarch64` / universal) and verify clean install & upgrade over prior builds.
- [ ] Extend the Fold release workflow to publish `Fold_<version>_android_arm64.apk` (or universal APK) alongside `Fold_<version>_x64-setup.exe` and combined `SHA256SUMS.txt` on GitHub Releases.
- [ ] Update `README.md` with Android installation steps, SHA-256 verification, and side-by-side Desktop + Android screenshots.

---

## 3. Post-MVP Roadmap (Android-Native Enhancements)

### Phase A5: Security & Privacy
- [ ] Integrate `tauri-plugin-biometric` for optional **Biometric / Device PIN App Lock** (fingerprint / face unlock / device credential) on cold launch and resume from background.
- [ ] Add `FLAG_SECURE` option in Settings to hide sensitive balances in the Android Recents/App Switcher preview and block screenshots when enabled.

### Phase A6: Recurring Bill Notifications
- [ ] Integrate `tauri-plugin-notification` (with Android 13+ `POST_NOTIFICATIONS` runtime permission prompt in Settings).
- [ ] Schedule local on-device reminders for upcoming/due recurring transactions with deep-link/action to open Fold and 1-tap post.

### Phase A7: Desktop ↔ Android Sync & Play Store (Optional)
- [ ] Design an optional, user-controlled sync mechanism preserving offline-first ownership (e.g., local Wi-Fi/LAN peer sync or encrypted backup file sync via user's own Drive/Syncthing folder with conflict detection).
- [ ] Package signed Android App Bundle (`pnpm tauri android build --aab`), prepare Play Console privacy/data-safety disclosures ("no data collected"), and publish to Google Play Store.

---

## 4. Definition of Done (Android v1 MVP)
- [ ] Zero desktop regressions (`tsc && vite build`, `vitest`, Windows NSIS build remain green).
- [ ] All 6 views and 3 transaction flows (Expense, Income, Transfer) are usable one-handed on a 360px-wide phone screen with no horizontal overflow or clipped modals.
- [ ] SQLite persistence survives app restarts and OS process kills; JSON backup/restore round-trips cleanly between Windows and Android.
- [ ] Signed release APK installs cleanly on a physical Android device and passes SHA-256 verification.
