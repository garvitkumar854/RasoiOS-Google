# Architecture - RasoiOS

## Overview

```
Browser (React SPA, Vite build in dist/)
   │  fetch /api/*   (HttpOnly session cookie or Bearer token)
   ▼
Express API  ── Vercel: api/index.ts (serverless)   Local: server.ts
   │  apps/api/src/router.ts  ->  domainService.ts (business rules, tenant checks, RBAC)
   ▼
DataStoreManager (store.ts)  ── whole app state held in memory, saved through a StateBackend
   ├─ Supabase table  rasoios_app_state   (production)
   ├─ Local file      data/rasoios-dev-store.json   (your PC without Supabase)
   └─ Supabase Storage bucket rasoios-backups   (backup ZIP files)
```

## Supabase usage (complete list)

| Feature | Used for | Code |
|---|---|---|
| Postgres table `rasoios_app_state` | The application state, one JSON row (`id='primary'`) with a `version` number | `persistence.ts` `SupabaseStateBackend` |
| Postgres function `rasoios_save_state` | Atomic "save only if nobody else saved first" | same, `database/supabase_setup.sql` |
| Storage bucket `rasoios-backups` (private) | Backup ZIPs at `<restaurantId>/<backupId>.zip` | `persistence.ts` `SupabaseBlobStore` |

Not used: Supabase Auth, Realtime, Edge Functions, anon/publishable key, `DATABASE_URL`.

## How a request is processed (consistency model)

1. The router lets **one request at a time** run per server instance.
2. `ensureLoaded()` asks Supabase for the stored `version` (tiny query). If another instance saved, the full state is reloaded.
3. The route handler changes the in-memory state and calls `save()` (marks it "dirty").
4. Before the response is sent, `flush()` writes the state with **compare-and-swap**: Supabase accepts it only if the version is still the one we loaded.
5. If another instance saved first, nothing is overwritten: the API answers `409 CONCURRENT_UPDATE`, drops the local change, and the browser (`src/lib/api.ts`) retries automatically (up to 3 times).
6. If the write fails (network, paused project) the API answers `503` and the change is not reported as saved.

This keeps data correct for a small/medium number of restaurants. Because the entire dataset is one JSON document, every save writes all of it; when you outgrow this (many restaurants, heavy order volume) the next step is moving orders/bills into real tables (see ROADMAP). Restaurant logos / UPI QR images are stored inline in the state, so keep them small.

## Real-time kitchen screen

`GET /api/tenant/kds/stream` is Server-Sent Events on a long-running server (instant). On Vercel the endpoint answers `POLL_FALLBACK` and the KDS page polls every few seconds.

## API routes

All under `/api`. "Tenant" routes need a logged-in restaurant user with the right role; "Admin" routes need Super Admin.

**Public:** `GET /health` · `GET /public/plans` · `POST /public/contact` · `GET /public/r/:slug/table/:token` · `POST /public/r/:slug/table/:token/orders` · `GET /public/r/:slug/orders/:orderId` · `POST /public/r/:slug/orders/:orderId/upi-submitted`

**Auth:** `POST /auth/register` · `/auth/verify-email` · `/auth/resend-verification` · `/auth/login` · `/auth/forgot-password` · `/auth/reset-password` · `/auth/logout` · `GET /auth/me` · `POST /auth/switch-workspace` · `POST /onboarding/restaurant`

**Tenant:** `/tenant/dashboard` · `/tenant/settings` (GET, PATCH) · `/tenant/menu` · `/tenant/categories` (+`/:id`) · `/tenant/menu-items` (+`/:id`) · `/tenant/dining-areas` · `/tenant/tables` (+`/:id`, `/:id/regenerate-qr`, `/:id/revoke-qr`) · `/tenant/orders` (+`/:id`, `/:id/status`) · `/tenant/kds/stream` · `/tenant/billing` · `/tenant/bills` · `/tenant/payments` · `/tenant/offers` (+`/:id`) · `/tenant/customers` · `/tenant/staff` (+`/:id`) · `/tenant/reports/summary` · `/tenant/reports/export.csv` · `/tenant/backups` (GET, POST, `/:id/download`, `/preview`, `/restore`) · `/tenant/subscription` (+`/change`)

**Admin:** `GET /admin/claim-status` · `POST /admin/auth` · `GET /admin/overview` · `/admin/restaurants/:id` (`/status`, `/extend-trial`, `/activate-subscription`, `/notify`, DELETE) · `/admin/plans` · `/admin/support/:id` · `/admin/settings`

## Frontend routes

`/` `/features` `/pricing` `/about` `/contact` `/terms` `/privacy` (public) · `/register` `/login` `/forgot-password` `/onboarding` · `/app/*` (restaurant workspace) · `/r/:slug/table/:token` (customer QR menu) · `/admin/*` (Super Admin)

## Tenant isolation

Every tenant record carries `restaurantId`. The server derives the restaurant only from the logged-in user's membership (never from request input), checks role permissions (`packages/shared/src/rbac.ts`), and filters every query by that id. Covered by tests in `tests/security-and-domain.test.ts`.
