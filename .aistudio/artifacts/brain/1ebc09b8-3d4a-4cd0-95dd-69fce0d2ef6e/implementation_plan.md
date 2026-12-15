# RasoiOS — Multi-Tenant Restaurant Management SaaS

A production-oriented, multi-tenant Restaurant Management SaaS platform built for Indian medium and large restaurants, featuring strict tenant isolation, self-service onboarding, table QR ordering, Waiter POS, real-time Kitchen Display System (KDS), decimal-safe GST billing, tenant self-service backup and restore, and a governed Super Admin control plane.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Confirmed Choices from Clarification**
> - **Brand & Visual Direction**: Crisp Warm Stone and Terracotta SaaS aesthetic with dual Light and Dark themes (brand working name: **RasoiOS**, configurable).
> - **Core Stack**: **Next.js (App Router)** frontend + **NestJS** modular backend + **Supabase** (PostgreSQL, Auth, Storage, Realtime).
> - **Database & Auth Tier**: Free-tier **Supabase** setup with PostgreSQL Row Level Security (RLS), paired with a zero-cost local development adapter so the full platform runs immediately before external keys are attached.
> - **Delivery Scope**: Full end-to-end delivery of Phase 0 architecture documentation alongside all core SaaS modules (Public Website, Onboarding, Restaurant Workspace, Customer QR Menu, Waiter POS, KDS, GST Billing & Payments, Backup/Restore, Super Admin, and Automated Cross-Tenant Tests).

> [!WARNING]
> **Environment & Runtime Decision Gate (Next.js + NestJS + Supabase in This Workspace)**
> - **What the Sandbox Provides**: This preview environment runs a single Node.js process on port 3000 with no local Docker daemon or pre-provisioned Supabase instance.
> - **Recommended Execution Strategy**: Organize the codebase around the requested **Next.js App Router + NestJS + Prisma/PostgreSQL** architecture, served on port 3000 through a unified Next.js + NestJS server bridge, with full **Supabase** integration via environment variables and an automatic **local persistent development adapter** when Supabase credentials are not yet configured.
> - **Fallback Protection**: If Next.js or NestJS compilation hits sandbox memory or compiler constraints during build verification, we will preserve the exact domain modules, PostgreSQL RLS migrations, Prisma schema, and Next/Nest workspace packages while running the interactive preview via the workspace's native React + Express runtime on port 3000.

---

## 1. Overview & Core Concept

- **What It Does**: Provides an end-to-end cloud operating system where independent restaurants register online, automatically provision an isolated workspace, configure menus and dining tables with secure QR codes, take dine-in QR and waiter orders, route tickets to a live Kitchen Display System, generate GST-compliant bills, track cash/UPI/card/split payments, export and restore their own data archives, and manage monthly/yearly plans.
- **Target Audience / Persona**:
  - **Restaurant Owners & Admins**: Configure branding, GST rules, menus, staff roles, subscriptions, reports, and data backups.
  - **Floor & Kitchen Staff (Managers, Cashiers, Waiters, Chefs)**: Operate Waiter POS, KDS ticket boards, and payment verification.
  - **Dine-in Guests**: Scan a table QR code on any mobile browser to browse, customize, order, and view the restaurant's UPI QR without installing an app or creating an account.
  - **Platform Super Admin**: Governs plans, feature entitlements, trial eligibility, account suspensions, inactivity reminders, revenue metrics, and audited support actions.
- **Key Value**: Strict database- and API-level tenant isolation (no cross-restaurant leakage), India-first defaults (`INR`, configurable `CGST/SGST`, `Asia/Kolkata` timezone), zero platform commission on customer payments, and independent tenant-owned backups.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Public Discovery & Self-Service Onboarding**:
   - Visitor explores the public marketing pages (`/`, `/features`, `/pricing`, `/about`, `/contact`, `/terms`, `/privacy`), reviews dynamic database-driven subscription plans, and clicks **Start Free Trial**.
   - Registration collects owner name, normalized email, mobile number, and password, enforces email verification and duplicate/trial-history checks, collects restaurant details (name, business email, contact, address, city, state, postal code, country, optional GSTIN, logo), provisions the restaurant workspace + initial branch + Owner membership + default settings, and lands on the guided onboarding checklist.
2. **Menu, Tables & QR Setup**:
   - Owner creates categories, bilingual dishes (English + Hindi name support), veg/non-veg indicators, spice levels, variants, add-ons, bestseller flags, and availability toggles.
   - Owner defines dining areas and tables; backend generates opaque cryptographic QR tokens per table with print/download QR sheets and one-click token regeneration/revocation.
3. **Mobile-First Customer QR Ordering**:
   - Guest scans a table QR (`/r/[slug]/table/[secure-token]`), sees restaurant-branded menu, filters veg/non-veg or categories, picks variants/add-ons, submits order with optional guest phone/name, and receives real-time status updates (`Pending` → `Accepted` → `Preparing` → `Ready` → `Served`).
   - If selecting UPI at checkout, guest sees the restaurant's uploaded UPI QR image; payment stays `Pending` until staff verifies and records it.
4. **Waiter POS & Kitchen Display System (KDS)**:
   - Waiters open draft orders by table, add items with kitchen notes, modify eligible drafts, and fire orders to kitchen.
   - Kitchen Display runs a high-contrast, full-screen operational board showing live ticket age timers, table number, item modifiers, preparation notes, and single-tap transitions (`Accept`, `Start Preparing`, `Mark Ready`, `Served`) pushed via real-time updates.
5. **GST Billing, Split Payments & Reports**:
   - Cashier opens an order bill calculated entirely server-side using decimal-safe arithmetic (subtotal, item/category discounts or time-bound offers, optional service charge, configurable CGST/SGST breakdown, final payable).
   - Cashier records Cash, UPI (manual reference ID), Card, or Split Payments and exports daily orders, revenue, payment method, top items, and GST summaries as CSV.
6. **Self-Service Backup & Safe Restore**:
   - Owner generates a versioned backup archive (manifest, checksums, JSON datasets, CSV sheets, media references—excluding password/auth secrets), previews archive metadata, and executes a transactional restore that automatically snapshots current workspace data beforehand and verifies tenant ownership.
7. **Super Admin Control Plane**:
   - Platform owner signs into `/admin/*` to manage subscription plans and database-driven feature entitlements, grant/extend trials, record manual SaaS subscription activations, send staged inactivity notifications, and review audit logs—with zero unrestricted access to private restaurant orders or customer data.

### Visual Identity & Theme

- **Aesthetic Direction**: Architectural hospitality software—crisp, tactile, and uncluttered like modern creative and developer tools, built for fast reading during busy restaurant service.
- **Color Palette & Dual-Theme Tokens** (60-30-10 discipline, `< 5%` neutral saturation):
  - **Light Mode**:
    - `--background`: `#FAF9F7` (Crisp Warm Stone canvas)
    - `--surface`: `#FFFFFF` & `--surface-muted`: `#F3F0EB` (structural cards/sidebars with `1px` `#E5E0D8` hairline borders)
    - `--foreground`: `#1A1816` & `--muted-foreground`: `#635D56`
    - `--primary` / `--accent`: `#C2410C` (Disciplined Terracotta strictly on primary CTAs, active nav indicators, focus rings)
  - **Dark Mode** (`.dark` class with `@custom-variant dark (&:where(.dark, .dark *));`):
    - `--background`: `#121110` (Deep Charcoal Stone)
    - `--surface`: `#1B1917` & `--surface-muted`: `#24211E` (`1px` `#2E2A26` hairline borders)
    - `--foreground`: `#F5F2ED` & `--muted-foreground`: `#A8A096`
    - `--primary` / `--accent`: `#EA580C` (High-contrast Terracotta for dark surfaces)
  - **Semantic Status Colors** (always paired with explicit text labels—never hue-only or pulsing dots):
    - Ready / Active / Paid: `#15803D` (Light) / `#22C55E` (Dark)
    - Preparing / Trialing / Warning: `#B45309` (Light) / `#F59E0B` (Dark)
    - Alert / Overdue / Failed / Non-Veg marker: `#B91C1C` (Light) / `#EF4444` (Dark)
- **Typography & Hierarchy** (strictly 2+1 font rule, zero `Inter`/`Geist`):
  - **Display & Headings**: `Plus Jakarta Sans` (tight tracking `-0.02em`, `text-wrap: balance` on hero headlines, weights `600`–`700`).
  - **Body & Controls**: `DM Sans` (`14px`–`16px` readable prose, single-line `whitespace-nowrap` controls).
  - **Data, Currency & KDS Timers**: `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every INR amount, GST column, table number, and elapsed timer.
- **Component Styling & Layout**:
  - **Top Bar Contract**: Public header uses strictly 3 zones (`Brand Wordmark` — `4–5 concise nav links` — `1 Primary CTA`), zero subtitle chips or floating stat pills.
  - **Workspace Shell**: Collapsible `256px` sidebar + contextual top breadcrumb bar + single-elevation hairline-bordered content panels (`border`, never cards-within-cards or thick left accent stripes).
  - **Zero-Pill Metadata**: Dates, categories, veg/non-veg indicators, and counts render as clean unboxed typographic text separated by `·` or `/`, reserving button styling strictly for interactive tabs/filters.
  - **Mobile QR Ordering**: Ergonomic thumb-zone layout (`44px+` touch targets, sticky bottom cart bar capped under `15%` viewport height, bottom-sheet item customizer) expanding cleanly on tablets/desktops.

### Interactive Feedback & Motion

- Sub-`200ms` transitions on tabs, drawers, and POS order additions using GPU-composited `transform` and `opacity` only (`prefers-reduced-motion` respected).
- Every data view provides populated state, empty state with primary action, geometry-matched skeleton loaders, and clear inline validation/error banners plus confirmation dialogs for destructive actions (suspensions, deletes, backup restores).
- Zero fake charts, zero placeholder buttons, and zero simulated telemetry tickers.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Unified Next.js + NestJS Runtime Bridge with Pluggable Persistence**
  - *Chosen Approach*: Modular monorepo layout (`apps/web`, `apps/api`, `packages/shared`, `docs/`) running on port 3000 via a unified server entrypoint, paired with a Repository/Adapter boundary supporting **Supabase (PostgreSQL + Auth + Storage + Realtime)** when env vars are set and an automatic **local persistent adapter** when running offline/free locally.
  - *Why*: Satisfies the requested Next.js + NestJS + Supabase architecture while guaranteeing the workspace runs live out of the box without paid keys or local Docker.
  - *Alternatives Considered*: Pure Vite SPA without NestJS structure (rejected per user's stack preference); requiring remote Supabase keys before boot (rejected because local experimentation must work immediately).

- **Decision 2: Strict PostgreSQL Row Level Security (RLS) with Per-Transaction Tenant Context**
  - *Chosen Approach*: Every tenant-owned table carries `restaurant_id` (and `branch_id` for V2 multi-outlet readiness). NestJS derives `restaurant_id` solely from the verified auth session + membership table—never from request bodies—and wraps every database query in a transaction that executes `SET LOCAL app.current_restaurant_id`, `SET LOCAL app.current_user_id`, and `SET LOCAL app.is_super_admin` under a non-superuser runtime DB role (`FORCE ROW LEVEL SECURITY`).
  - *Why*: Enforces defense-in-depth so even a missed `WHERE` clause in application code cannot leak another restaurant's records.
  - *Alternatives Considered*: Application-only filtering (insufficient security); superuser service-role queries across all endpoints (silently bypasses RLS).

- **Decision 3: Decimal-Safe Backend Financial Engine & Idempotent Ordering**
  - *Chosen Approach*: All monetary values are stored as fixed-precision decimals (`DECIMAL(12,2)` / integer paise arithmetic via `decimal.js` on the backend). Orders and payments require client-generated idempotency keys to block duplicate submissions on retries.
  - *Why*: Prevents floating-point rounding drift in GST invoices and duplicate kitchen tickets/payments.
  - *Alternatives Considered*: Frontend price/total submission (unsafe; never trust client totals).

- **Decision 4: Opaque Table QR Tokens & Independent Staff UPI Verification**
  - *Chosen Approach*: Public customer routes resolve tables through unguessable opaque tokens (`/r/[slug]/table/[secure-token]`) scoped to an active restaurant and table, revocable anytime. Customer UPI selection displays the restaurant's own uploaded QR image and keeps payment status `Pending` until a Cashier/Manager/Owner confirms receipt.
  - *Why*: Prevents table spoofing and fraudulent "I paid" auto-completions, and keeps customer money directly with the restaurant.
  - *Alternatives Considered*: Sequential table IDs in URLs or gateway webhook integration in V1.

- **Decision 5: Versioned Self-Service Backup Archive with Pre-Restore Snapshot**
  - *Chosen Approach*: Generates a downloadable JSON + CSV + manifest + SHA-256 checksum archive scoped strictly to the authenticated `restaurant_id`, excluding password hashes/auth secrets. Restoring validates archive schema version, checksum integrity, and tenant ownership, automatically takes a pre-restore snapshot first, and restores inside an atomic transaction.
  - *Why*: Eliminates arbitrary SQL injection risks and protects against accidental data loss during restore.
  - *Alternatives Considered*: Raw SQL dump imports (unsafe in multi-tenant shared PostgreSQL).

- **Decision 6: Governed Super Admin Isolation & Database-Driven Entitlements**
  - *Chosen Approach*: Super Admin operates on platform-level tables (`restaurants`, `plans`, `plan_entitlements`, `subscriptions`, `trial_eligibility`, `audit_logs`, `support_requests`) without unrestricted browsing of tenant orders/customers. Plan limits (max tables, staff, menu items, KDS access, backup exports) come from database-driven entitlement rows rather than hardcoded constants.
  - *Why*: Protects merchant privacy and lets the platform owner adjust pricing and limits without code deploys.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture Diagram

```
┌───────────────────────────────────────────────────────────────────────────┐
│                   NEXT.JS APP ROUTER FRONTEND (apps/web)                  │
│  ┌──────────────┐ ┌─────────────────────┐ ┌────────────┐ ┌─────────────┐ │
│  │ Public Site  │ │ Restaurant Workspace│ │ Customer QR│ │ Super Admin │ │
│  │ / /pricing   │ │ /app/dashboard..pos │ │ /r/[slug]  │ │ /admin/*    │ │
│  │ /register    │ │ /app/kitchen..backup│ │ /table/tok │ │ Plans/Audit │ │
│  └──────┬───────┘ └──────────┬──────────┘ └─────┬──────┘ └──────┬──────┘ │
└─────────┼────────────────────┼──────────────────┼────────────────┼────────┘
          │ Verified JWT / Session + Idempotency-Key (HTTPS/REST)  │
┌─────────▼────────────────────▼──────────────────▼────────────────▼────────┐
│                    NESTJS MODULAR API (apps/api)                          │
│  ┌─────────────────────────────────────────────────────────────────────┐ │
│  │ Auth & Membership Guard  ──► RBAC Policy Check ──► Entitlement Check│ │
│  └─────────────────────────────────┬───────────────────────────────────┘ │
│  ┌──────────────┐ ┌─────────────┐ ┌▼────────────┐ ┌────────────────────┐ │
│  │ Onboarding & │ │ Menu, Table │ │ Orders, KDS │ │ Billing/GST, Pay,  │ │
│  │ Trial Guard  │ │ & QR Tokens │ │ & Waiter POS│ │ Reports & Backups  │ │
│  └──────┬───────┘ └──────┬──────┘ └──────┬──────┘ └─────────┬──────────┘ │
│         └────────────────┴───────┬───────┴──────────────────┘            │
│                         ┌────────▼────────┐                              │
│                         │ Tenant Context  │  SET LOCAL app.current_*     │
│                         │ Transaction Mgr │  (Zero Client tenant_id Trust)│
│                         └────────┬────────┘                              │
└──────────────────────────────────┼───────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼───────────────────────────────────────┐
│              DATA, AUTH, REALTIME & STORAGE ABSTRACTION                  │
│  ┌───────────────────────────────────┐ ┌──────────────────────────────┐ │
│  │ Supabase PostgreSQL + Prisma + RLS│ │ Local Dev Persistence Adapter│ │
│  │ Supabase Auth / Storage / Realtime│ │ (Zero-Cost Offline Mode)     │ │
│  └───────────────────────────────────┘ └──────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

### Data Model & Core Entities

- **Identity & Tenancy**: `users`, `platform_admins`, `restaurants` (slug, GSTIN, currency `INR`, timezone `Asia/Kolkata`, status), `branches` (default primary branch per workspace for V2 multi-outlet readiness), `restaurant_memberships` (`OWNER`, `RESTAURANT_ADMIN`, `MANAGER`, `CASHIER`, `WAITER`, `CHEF`), `restaurant_settings` (tax rules, receipt config, branding, UPI QR path), `trial_eligibility` (normalized email hash + trial consumed flag surviving account deletion).
- **Plans & Subscriptions**: `subscription_plans`, `plan_entitlements` (feature keys & numeric limits), `subscriptions` (`TRIALING`, `ACTIVE`, `EXPIRED`, `PAST_DUE`, `CANCELLED`, `SUSPENDED`), `subscription_history`, `saas_payment_records` (strictly separated from restaurant customer payments).
- **Menu & Floor Operations**: `menu_categories`, `menu_items` (English & Hindi names, veg/non-veg, spice level, variants, add-ons, availability, out-of-stock, display order), `dining_areas`, `tables`, `table_qr_tokens` (opaque token, active/revoked state).
- **Orders, Billing & Payments**: `customers`, `orders` (idempotency key, source `QR` / `WAITER`, status `PENDING` → `ACCEPTED` → `PREPARING` → `READY` → `SERVED` → `CANCELLED`), `order_items`, `order_status_history`, `discounts_and_offers`, `bills` (server-calculated decimal subtotal, discount, CGST/SGST/service charge, payable), `bill_tax_breakdowns`, `payments` (`CASH`, `UPI`, `CARD`, `SPLIT`; status `PENDING`, `PARTIALLY_PAID`, `PAID`, `FAILED`, `REFUNDED`).
- **Governance & Recovery**: `backup_jobs` & `backup_metadata` (version, SHA-256 checksum, record counts), `audit_logs` (tenant & Super Admin actions), `notifications`, `support_requests`.

### Interactive Component & State Mapping

- **Auth & Onboarding Wizard**: Validates email normalization, handles existing-user sign-in redirect, runs email verification and trial eligibility check before creating workspace + branch + settings atomically.
- **Menu & Table/QR Manager**: CRUD modals/drawers for categories, bilingual items, variants/add-ons, dining areas, and printable/downloadable QR cards with instant token revocation.
- **Customer QR Ordering Shell**: Category tabs, veg/non-veg segmented filter, variant/add-on bottom sheet, optimistic cart state, idempotent order submit, and live order tracker + restaurant UPI QR display.
- **Waiter POS & KDS**: Split-pane POS (table picker, menu grid, live order editor, kitchen fire button) connected via real-time stream to the KDS Kanban/ticket grid with elapsed age timers and one-tap kitchen status controls.
- **Billing, Payments & Reports**: Server-computed bill generator with discount/offer eligibility verification, split-payment tender modal, live dashboard KPIs, Recharts revenue/status visualizations, and CSV downloaders.
- **Backup & Restore Workbench**: One-click archive builder, downloadable checksummed bundle, file upload validator, pre-restore diff/summary preview modal, and automatic pre-restore safety snapshot.
- **Super Admin Console**: Filterable restaurant table, plan & entitlement editor, trial extension/grant dialog, manual subscription activation, staged inactivity notification composer, controlled deletion workflow, and immutable audit log viewer.

### Security Safeguards & Test Verification Strategy

- **Tenant Isolation**: Derive active `restaurant_id` exclusively from verified session + membership; validate every tenant-scoped file upload/download path; enforce PostgreSQL RLS policies with `FORCE ROW LEVEL SECURITY`.
- **Input & Financial Integrity**: Shared Zod validation on client and NestJS DTO pipes on server; zero raw HTML injection; zero client-supplied totals/prices/payment states; parameterized queries across all DB operations.
- **Automated Acceptance Suite**: Cross-tenant isolation integration tests (Restaurant A vs. Restaurant B across APIs, files, reports, and backups), GST decimal calculation unit tests, role authorization matrix tests, and end-to-end backup-modify-restore verification tests.
