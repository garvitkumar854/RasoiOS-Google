# Implementation Roadmap — RasoiOS

- **Phase 0 — Architecture & Planning**: SRS, Architecture, API specs, Security model, Design System, Backup format. *(Complete)*
- **Phase 1 — Foundation**: Shared Zod schemas, decimal GST calculator, dual-theme UI primitives, public website (`/`, `/features`, `/pricing`, `/about`, `/contact`, `/terms`, `/privacy`).
- **Phase 2 — Auth & Tenancy**: Registration, email verification, password recovery, trial eligibility anti-abuse ledger, onboarding wizard, RBAC memberships, cross-tenant tests.
- **Phase 3 — Platform Admin**: Super Admin console (`/admin/*`) for plans, database entitlements, trials, manual SaaS subscriptions, account suspension/deletion, notifications, support, and audit logs.
- **Phase 4 — Restaurant Foundation**: Dashboard KPIs, business profile & UPI QR/GST settings, categories, bilingual menu items with variants/add-ons, dining areas, tables & revocable opaque QR codes.
- **Phase 5 — Ordering & KDS**: Mobile-first Customer QR menu (`/r/:slug/table/:token`), Waiter POS, real-time Kitchen Display System (KDS) via SSE/Realtime.
- **Phase 6 — Billing, Payments & Reports**: Server-side GST billing, offers/discounts, Cash/UPI/Card/Split payment recording, manual UPI confirmation, Recharts analytics & CSV exports.
- **Phase 7 — Tenant Backups & Restore**: Self-service `.zip` archive generation, checksummed preview, automatic pre-restore snapshot, atomic restore, audit logs.
- **Phase 8 — Verification & Hardening**: Cross-tenant isolation tests, GST math unit tests, backup-restore tests, type checks, and production build verification.
- **Phase 8 — Scale-up (future)**: move orders/bills/payments from the single JSON state into real Postgres tables, media uploads to Supabase Storage, Supabase Realtime for the KDS on Vercel.
