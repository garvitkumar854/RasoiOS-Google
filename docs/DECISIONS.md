# Architectural & Product Decisions — RasoiOS

## 1. Exact Technology Versions
- **Runtime**: Node.js `v22.24.0`, TypeScript `^7.0.2` (with `experimentalDecorators: true`).
- **Frontend & UI**: React `19.0.1`, Tailwind CSS `^4.3.3`, Recharts, Lucide React, Motion `^12.23.24`, Next.js App Router workspace blueprint (`apps/web`).
- **Backend & Validation**: Express `^4.21.2` + modular NestJS-patterned controllers/services (`apps/api`), Zod, `decimal.js`, `qrcode`, `jszip`, `@supabase/supabase-js`.
- **Database**: PostgreSQL with Prisma ORM schema & explicit SQL RLS migrations (`database/`).

## 2. Monorepo Structure & AI Studio Runtime Bridge
- Repository includes `apps/web`, `apps/api`, `packages/shared`, `database`, `infra`, and `docs`.
- **Conflict Resolved**: The Master Prompt specifies a Next.js + NestJS + Docker PostgreSQL/Supabase setup, while the AI Studio preview container executes on port `3000` with Vite + Express (`tsx server.ts`) and no local Docker daemon.
- **Solution**: `server.ts` executes the real modular API controllers from `apps/api` under `/api/*` and serves the live frontend on port `3000`, while `apps/web`, `database/`, and `infra/` maintain the full Next.js + Prisma + PostgreSQL RLS + Docker deployment artifacts.

## 3. Authentication & Trial Eligibility
- Passwords hashed with salted `scrypt`; sessions verified server-side via Bearer token + `HttpOnly; Secure; SameSite=None; Partitioned` cookie.
- Trial eligibility stores a normalized SHA-256 email hash in `trial_eligibility` that persists across workspace deletion to block duplicate free trials on the same verified email.

## 4. Database & Persistence Adapter Strategy
- When `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `DATABASE_URL` are configured, the platform binds to Supabase PostgreSQL/Auth/Storage.
- When running locally without external paid/cloud credentials, the backend uses a persistent server-side store (`data/dev-store.json` + in-memory transactional locking) seeded with two isolated demo restaurants (`Spice Courtyard`, `Dakshin Coastal`) and Super Admin for immediate cross-tenant testing.

## 5. Non-Negotiable Business Guardrails
- Default currency `INR`, timezone `Asia/Kolkata`, configurable CGST/SGST.
- Zero client-supplied prices, taxes, discounts, or `restaurant_id`.
- Customer UPI "I have paid" never auto-confirms payment; staff verification is mandatory.
- Super Admin has no unrestricted view into restaurant orders, bills, or customer lists.
