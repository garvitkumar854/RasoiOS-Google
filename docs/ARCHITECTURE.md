# System Architecture — RasoiOS

## 1. High-Level Architecture
RasoiOS is structured as a modular monorepo serving four distinct application surfaces over a unified tenant-aware API:

```
┌───────────────────────────────────────────────────────────────────────────┐
│                         CLIENT INTERFACES                                 │
│  Public Site (/ /features /pricing) │ Restaurant Workspace (/app/*)       │
│  Customer Mobile QR (/r/:slug/...)  │ Super Admin Console (/admin/*)      │
└───────────────────────────────────────┬───────────────────────────────────┘
                                        │ HTTPS REST + SSE Realtime
                                        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                    MODULAR BACKEND API (apps/api)                         │
│  Auth & Session Guard ─► Membership & RBAC Guard ─► Plan Entitlement Guard│
│  Modules: Onboarding, Tenancy, Plans, Menu, Tables/QR, Orders, KDS,       │
│           Billing/GST, Payments, Offers, Reports, Backups, SuperAdmin     │
└───────────────────────────────────────┬───────────────────────────────────┘
                                        │ Per-Transaction Tenant Context
                                        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│              PERSISTENCE, AUTH, REALTIME & STORAGE LAYER                  │
│  • Production/Cloud: Supabase PostgreSQL (Prisma + RLS), Auth, Storage    │
│  • Local Dev Adapter: Transactional Server Store (Zero-Cost Offline Mode) │
└───────────────────────────────────────────────────────────────────────────┘
```

## 2. Monorepo & Workspace Layout
- `apps/web`: Next.js App Router blueprint & route configuration aligned with the shared React UI components.
- `apps/api`: Modular NestJS-patterned backend controllers, services, guards, and domain engines.
- `packages/shared`: Shared TypeScript contracts, Zod validation schemas, RBAC permissions matrix, and `decimal.js` financial calculator.
- `database`: Prisma schema (`schema.prisma`), PostgreSQL RLS SQL migrations (`0001_rls_and_policies.sql`), and seed definitions.
- `infra`: Docker Compose local PostgreSQL/API/Web configuration and environment templates.
- `docs`: Phase 0 architecture, security, database, API, design system, and disaster recovery specifications.

## 3. Runtime Execution & Port-3000 Bridge
In the AI Studio single-container preview environment, `server.ts` mounts the modular API router from `apps/api` under `/api/*` alongside Vite's dev/production frontend middleware on port `3000`. When `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `DATABASE_URL` are configured, the backend connects to Supabase; when unconfigured in free local/sandbox testing, it uses the transactional local persistence adapter with identical RBAC, idempotency, decimal math, and cross-tenant isolation enforcement.
