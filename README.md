# Social Spin

Production-hardened React + Express + SQLite gaming/community portal.

## What was fixed

- Cookie-only authentication; no auth token is persisted in `localStorage`.
- Permanent production session-secret requirement.
- Username is stored, unique, validated, and can be used to sign in.
- Registration starts players at 1,000 points and records point transactions.
- Referral bonuses are recorded in the point ledger.
- Real password-change endpoint from the authenticated profile.
- Real password-reset flow with single-use, 30-minute tokens and Resend email support.
- Login, registration, admin bootstrap, reset, and other sensitive endpoints are rate-limited.
- Security headers are applied globally.
- Admin bootstrap always requires `ADMIN_PASSCODE`.
- Google OAuth callback messaging is restricted to the same origin.
- Existing SQLite databases receive backward-compatible username/password-reset/point-ledger migrations.
- Admin/player authorization boundaries remain enforced server-side.
- Hardened Supabase RLS reference schema, including protection for role/points/tier/referral fields and support-message sender identity.
- Added `/api/health` and a production deployment guide.
- Removed secrets, local database files, build output, and `node_modules` from the distributable source package.

## Important architecture note

The current runtime application uses **Express + SQLite** as its live data store. The included `supabase/schema.sql` is a hardened Supabase schema/reference, but Supabase environment variables do not automatically migrate the runtime to PostgreSQL.

Because SQLite requires persistent storage, deploy the Node server on a host with a persistent disk. Do **not** deploy the current backend to Vercel serverless; this package intentionally has no Vercel serverless adapter because SQLite must persist on disk.

See `DEPLOYMENT.md` for production setup.

## Local development

```bash
npm install
npm run build
npm start
```

For development with Vite middleware:

```bash
npm run dev
```

Required production variables are documented in `.env.example`.

## Verification

```bash
tsc --noEmit
npm run build
npm test
```

Never commit `.env`, `data/socialspin.db`, `data/socialspin.db-wal`, or `data/socialspin.db-shm`.
