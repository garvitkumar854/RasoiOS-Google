# API Specification — RasoiOS

All authenticated requests require a verified Bearer token (or HttpOnly session cookie) and never accept `restaurant_id` from client payloads as proof of authorization. Active tenant context is derived from the user's verified membership.

## 1. Public & Auth Endpoints
- `GET /api/public/plans` — Active subscription plans & database-driven entitlements.
- `POST /api/public/contact` — Submit public sales/support inquiry.
- `POST /api/auth/register` — Register owner account + issue email verification token.
- `POST /api/auth/verify-email` — Complete email verification.
- `POST /api/auth/resend-verification` — Re-issue verification token.
- `POST /api/auth/login` — Authenticate owner, staff, or Super Admin.
- `POST /api/auth/logout` — Revoke current session.
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` — Tokenized password recovery.
- `GET /api/auth/me` — Current user, active memberships, role permissions, and subscription status.

## 2. Onboarding & Workspace Settings
- `POST /api/onboarding/restaurant` — Checks `trial_eligibility`, creates restaurant, primary branch, default settings, Owner membership, and initial trial/free subscription atomically.
- `GET /api/tenant/dashboard` — Live operational KPIs, order counts, payment summary, open tables, recent activity.
- `GET /api/tenant/settings` & `PATCH /api/tenant/settings` — Update profile, GST rules, receipt header/footer, UPI QR image data/URL, branding, and order preferences.

## 3. Menu, Tables & QR
- `GET/POST/PATCH/DELETE /api/tenant/categories` — Category CRUD & display order.
- `GET/POST/PATCH/DELETE /api/tenant/menu-items` — Dish CRUD (English/Hindi names, veg/non-veg, spice level, variants, add-ons, availability, out-of-stock).
- `GET/POST/DELETE /api/tenant/dining-areas` — Dining area CRUD.
- `GET/POST/PATCH/DELETE /api/tenant/tables` — Table CRUD & QR token management (`POST /api/tenant/tables/:id/regenerate-qr`).

## 4. Customer QR Ordering (Public Opaque Token)
- `GET /api/public/r/:slug/table/:token` — Resolves active restaurant menu, branding, and table context (rejects revoked tokens).
- `POST /api/public/r/:slug/table/:token/orders` — Idempotent customer order creation (`Idempotency-Key` required).
- `GET /api/public/r/:slug/orders/:orderId?token=...` — Live order status & restaurant UPI QR display.

## 5. Waiter POS, KDS, Billing, Payments, Offers & Reports
- `GET/POST/PATCH /api/tenant/orders` — List/filter active orders, create Waiter POS order, edit draft items.
- `PATCH /api/tenant/orders/:id/status` — Validated kitchen transitions (`ACCEPTED`, `PREPARING`, `READY`, `SERVED`, `CANCELLED`).
- `GET /api/tenant/kds/stream` — Server-Sent Events (SSE) real-time kitchen stream scoped strictly to authenticated `restaurant_id`.
- `POST /api/tenant/bills/calculate` & `POST /api/tenant/bills` — Server-side decimal GST bill calculation & generation.
- `POST /api/tenant/payments` — Record Cash, UPI (manual reference), Card, or Split tender; updates bill `payment_status` separately from `order.status`.
- `GET/POST/PATCH/DELETE /api/tenant/offers` — Fixed/percentage discounts, date windows, item/category scope.
- `GET/POST/PATCH /api/tenant/staff` — Invite/create staff accounts, assign roles, toggle active status.
- `GET /api/tenant/reports/summary` & `GET /api/tenant/reports/export.csv` — Daily orders, revenue, payment breakdown, top items, GST summary.

## 6. Tenant Self-Service Backup & Restore
- `GET /api/tenant/backups` & `POST /api/tenant/backups` — List and generate tenant-scoped backup archive.
- `GET /api/tenant/backups/:id/download` — Download versioned `.zip` archive.
- `POST /api/tenant/backups/preview` — Upload `.zip` archive, verify schema version, SHA-256 checksum, and tenant ownership.
- `POST /api/tenant/backups/restore` — Creates automatic pre-restore snapshot and atomically restores tenant data.

## 7. Super Admin Control Plane (`/api/admin/*`)
- `GET /api/admin/overview` — Platform aggregate counts, SaaS subscription revenue, trial conversions (zero tenant operational records).
- `GET /api/admin/restaurants`, `PATCH /api/admin/restaurants/:id/status`, `POST /api/admin/restaurants/:id/notify`, `DELETE /api/admin/restaurants/:id`.
- `GET/POST/PATCH /api/admin/plans` — Manage plans and database-driven entitlements.
- `GET/PATCH /api/admin/subscriptions` & `POST /api/admin/trials/:restaurantId/extend`.
- `GET /api/admin/support`, `PATCH /api/admin/support/:id`, `GET /api/admin/audit-logs`, `GET/PATCH /api/admin/settings`.
