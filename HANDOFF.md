# Social Spin Handoff

## Step 1 (Backend) — Completed
- **Schema (`src/server/db.ts`)**: Added `game_name` and `note` columns to `wallet_transactions` (with backward-compatible `ALTER TABLE` migration).
- **Game Recharge (`server.ts`)**:
  - `POST /api/recharge-requests`: validates integer `1..100000` and checks `wallet_balance >= amount` (returns `400 "Not enough balance, contact support"` if insufficient; nothing deducted at request time).
  - `POST /api/admin/recharge-requests/:id/complete`: accepts `{ deduction }` (defaults to requested amount), re-checks `status === 'pending'` and `wallet_balance >= deduction` (returns `400 "Player balance too low"` if insufficient), subtracts `deduction` from `users.wallet_balance`, inserts `wallet_transactions` (`type = 'game_recharge'`, negative `amount`, `balance_after`, `request_id`, `game_name`, `note`, `admin_id`), and marks request completed in one SQLite transaction.
  - `POST /api/admin/recharge-requests/:id/reject`: no wallet change; notifies player `"Request declined, please contact support"`.
- **Admin Website Wallet (`server.ts`)**:
  - `GET /api/admin/wallet/players?q=`
  - `GET /api/admin/wallet/players/:userId`
  - `POST /api/admin/wallet/adjust` (requires `note`, `type = 'admin_load' | 'admin_adjust'`, non-negative check)
  - `POST /api/admin/wallet/recalculate` (one-time safe recalculation from `wallet_transactions`)
- **Tests (`verify_tests.ts`)**: Updated Test 15 for wallet load, custom deduction on Done, insufficient balance at request & Done, reject, double-Done, admin-only access, and non-negative balance.

## Step 2 (Admin UI) — Completed
- Renamed menu item and header counter `"Wallet recharges"` -> `"Game recharges"` in `AdminInbox.tsx`.
- Updated `AdminRechargeRequests.tsx` with editable `"Wallet deduction"` field (defaulting to requested amount), live `"Website wallet preview"` (`before -> after`), and **Done** / **Reject** buttons calling `POST /api/admin/recharge-requests/:id/complete` with `{ deduction }`.
- Added `AdminWallet.tsx` and `"Wallet"` menu item in `AdminInbox.tsx` / `AdminBroadcast.tsx`: player search, selected player's balance, amount + required note + **Add** / **Subtract** buttons, and transaction history list.

## Step 3 (Player UI & Verification) — Completed
- Updated `DashboardHomeView.tsx` and `gamePortal.ts`: recharge sheet blocks requests above `walletBalance` with `"Not enough balance, contact support"`, shows `"Recharge successful"` on completion, and `"Request declined, please contact support"` on rejection.
- Removed player-facing wallet top-up/deposit buttons from `DashboardLayout.tsx`; header displays live website wallet balance.
- Verified `npm run typecheck` (0 errors) and `npm test` (15 passed, 0 failed).
- One-time balance recalculation endpoint (admin-only): `POST /api/admin/wallet/recalculate` (recomputes `users.wallet_balance` from `wallet_transactions`).
