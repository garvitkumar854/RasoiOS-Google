# RasoiOS - Multi-Tenant Restaurant Management SaaS

Dine-in QR ordering, Waiter POS, Kitchen Display (KDS), GST billing, UPI/Cash/Card settlement, per-restaurant backup & restore, and a Super Admin console. Built for Indian restaurants.

**Stack:** React 19 + Vite + Tailwind (frontend) · Express API (`apps/api`) · Supabase (database + backup storage) · deployed on Vercel.

## Quick start

```bash
npm install
cp .env.example .env     # Windows: Copy-Item .env.example .env
npm run dev              # http://localhost:3000
```

Without Supabase keys it runs on a local file, so you can try everything immediately.
**For Supabase + Vercel, follow [SETUP.md](SETUP.md)** - it has every step.

## Project layout

| Path | What it is |
|---|---|
| `src/` | React app (public site, login, restaurant workspace, customer QR page, super admin) |
| `apps/api/src/router.ts` | All HTTP routes (`/api/...`) |
| `apps/api/src/domainService.ts` | Business logic (auth, menu, orders, billing, subscriptions, admin) |
| `apps/api/src/store.ts` + `persistence.ts` + `supabase.ts` | Where data is saved (Supabase / local file) |
| `apps/api/src/backupService.ts` | Backup ZIP build + safe restore |
| `packages/shared/` | Types, validation schemas, GST/money maths, role permissions |
| `api/index.ts` | Vercel serverless entry (wraps the same Express router) |
| `server.ts` | Local / self-hosted server (API + frontend) |
| `database/supabase_setup.sql` | The one SQL script to run in Supabase |
| `docs/` | Architecture, security, backup format, requirements |

## Commands

`npm run dev` · `npm test` · `npm run lint` (type-check) · `npm run build` · `npm start` (production mode locally)
