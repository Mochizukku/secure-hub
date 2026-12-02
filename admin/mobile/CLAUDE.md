# CLAUDE.md — SecureTS Admin Mobile

Rules for `admin/mobile`. They add to `../CLAUDE.md`, which still applies in full.

@../CLAUDE.md

## Strict rules

1. **Web parity.** Build a mobile feature only if `admin/web` has it, and name the web counterpart (view, route, or class) in the status table below. If the web has no counterpart, ask the owner first.
2. **Same behavior.** Labels, limits, filters, page size, prices, and wording come from the web admin. The layout may change to suit a phone (tables become cards); the meaning may not.
3. **Boundaries.** Edit only inside `admin/`. Never change the response shape of `AdminDashboardController::overview()`. Never write to Supabase without the owner's OK.
4. **Shared server logic.** Use the existing `/admin/api/*` endpoints and `app/Admin/*` classes. Never copy server rules (tiers, revenue, filters, allowlist) into the app. Add an endpoint only when the web version needs a session.
5. **Security.**
   - Sign-in matches the web: password, then emailed code. No endpoint may issue a token from the password alone.
   - Tokens live only in `expo-secure-store` (memory on Expo web). Codes, passwords, and challenges stay in memory and are never logged.
   - A 401 or 403 clears the token and returns to sign-in.
   - Every admin API route except sign-in stays behind `EnsureAdmin`. Never exempt a session-capable route from CSRF; exempt bearer-token requests only.
   - Lock, revoke, and recover actions ask for confirmation first.
6. **Design.** Colors, spacing, and radius come from `useTheme()`; no color literals outside `theme/ThemeContext.tsx`. Offer only the theme options the web offers (`AdminPreferences::OPTIONS`). Touch targets are at least 44 pt. Font weights are 400, 500, or 600. One primary action per screen.
7. **Code.** API calls only through `api/client.ts`. Native React state only. No new packages without the owner's OK. `npx tsc --noEmit` must pass.
8. **Testing.** Every server change needs a Pest test (success and failure) in `admin/web/tests`, on in-memory SQLite, never Supabase.
9. **Delivery.** One batch at a time. Stop and wait for the owner's "Next".

## Parity status

| Batch | Feature | Web counterpart | Mobile status |
|---|---|---|---|
| 1 | Emailed code at sign-in | `AdminAuthController::login/verifyOtp/resendOtp`, `views/admin/otp.blade.php` | Built, see `../CLAUDE.md` for what is verified |
| 2 | Tabs and dashboard sales statistics | `dashboard.blade.php`, `GET /admin/api/summary` | Built 2026-11-30. `AdminShell.tsx` holds the menu: add a `TABS` entry only when its screen exists. Dashboard shows KPIs, sales, and the first 5 devices and audit events. `hooks/useAdminData.ts` loads data; `components/ui.tsx` has shared pieces. Verified by Pest and in Expo web against a mock API; not on a phone or real data |
| 3 | Users, sessions, audit, purchases tables with search and filters | `GET /admin/api/tables/{table}` and `/values`, `ServerTable` in `app.js` | Built 2026-11-30. `AdminTable.tsx` renders every table (add a `VIEWS` entry for a new one); `components/TableFilters.tsx` has the column filter, value picker, and search. The shell keeps each table's filters and page between tabs. The dashboard keeps 5-row previews without filters, and the web's on-screen global search is not copied (each table has search). Verified by Pest and in Expo web against a mock API; not on a phone or real data |
| 4 | Lost device actions | `POST /admin/api/devices/{device}/action` | Built 2026-11-30. `DeviceActions.tsx` on Lost Device Recovery: Lock, Revoke, Recover, each confirmed first. Uses `POST /admin/api/token/devices/{device}/action` (same controller method, bearer tokens only, see `EnsureAdminToken`). Not retried after a lost reply. Verified by Pest with CSRF on and in Expo web against a mock API; not on a phone or real data |
| 5 | System status, theme and personalization | `AdminDashboardController::status/savePreferences` | Built 2026-12-02. `AdminStatus.tsx` shows the web's two cards from `/admin/api/summary` (refreshed every minute, like the web). `AdminPersonalize.tsx` previews choices right away and saves through `GET/POST /admin/api/token/preferences`; the server sends options and defaults, so the app copies none. Choices are shared with the web console, and the start page opens after sign-in. `buildTheme()` in `theme/ThemeContext.tsx` holds the light and accent colors (from the web's `app.css`); dark + blue is still the palette. Verified by Pest and in Expo web against a mock API; not on a phone or real data |
| 6 | Receipt (shown in the app, no printing) | `AdminReceiptController`, `PurchaseReceipt` | Built 2026-12-02. "Receipt" on each Purchase History card opens `components/ReceiptButton.tsx`, the web receipt's sections as cards, from `GET /admin/api/token/purchases/{id}/receipt` (same `PurchaseReceipt::find()`, `no-store`). Kept in memory only while open; no printing or file. Card details need `STRIPE_SECRET`, as on the web. Verified by Pest and in Expo web against a mock API; not on a phone, real data, or a real Stripe card |
