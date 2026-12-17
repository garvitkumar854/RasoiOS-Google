# Software Requirements Specification (SRS) — RasoiOS

## 1. Purpose & Scope
RasoiOS is a multi-tenant Restaurant Management SaaS platform built initially for medium and large restaurants in India (`INR`, configurable `CGST/SGST`, `Asia/Kolkata` timezone). Each restaurant operates inside a strictly isolated tenant workspace without platform-owner intervention in daily operations.

## 2. User Roles & Capabilities
1. **Platform Super Admin**: Manages SaaS subscription plans, database-driven feature entitlements, trial policies, manual subscription activations, account suspensions/reactivations, staged inactivity reminders, controlled account deletions, support requests, and audit logs. Has zero unrestricted access to tenant operational orders, bills, or customer lists.
2. **Restaurant Owner**: Completes onboarding, manages profile/branding/GST/UPI QR settings, manages staff & roles, configures menus/tables/QRs, accesses reports, triggers self-service backups & restores, and manages workspace subscriptions.
3. **Restaurant Admin / Manager**: Operational oversight of menu, tables, discounts/offers, orders, billing, payments, staff, and reports.
4. **Cashier**: Generates server-calculated GST bills, applies eligible offers/discounts, verifies UPI/card/cash/split payments.
5. **Waiter**: Opens table orders, edits eligible draft orders, fires tickets to kitchen, tracks order status.
6. **Chef / Kitchen Staff**: Operates real-time Kitchen Display System (KDS) (`Accept`, `Preparing`, `Ready`, `Served`).
7. **Dine-In Guest (Unauthenticated QR Customer)**: Scans opaque table QR URL `/r/:slug/table/:token`, browses branded menu, customizes variants/add-ons, submits order, views live order status, and views restaurant UPI QR for payment.

## 3. Functional Requirements Summary
- **Self-Service Onboarding & Anti-Abuse**: Email normalization, unique email enforcement, email verification flow, password reset, trial eligibility ledger surviving account deletion, automatic provisioning of restaurant, default primary branch, default settings, and trial subscription.
- **Multi-Tenancy & Isolation**: Every tenant entity bound to `restaurant_id`; backend derives tenant context exclusively from verified session + membership; enforced in the API layer (membership + role checks on every query).
- **Menu & Floor Operations**: Categories, bilingual (English/Hindi) dishes, veg/non-veg indicators, spice levels, variants, add-ons, availability/out-of-stock toggles, dining areas, tables, revocable opaque QR tokens.
- **Orders, POS & KDS**: Idempotent order creation, server-side status state machine, real-time SSE/Realtime broadcast to KDS and guest trackers.
- **Billing, GST & Payments**: Decimal-safe backend arithmetic (`decimal.js`), configurable CGST/SGST and service charges, time-bound offers/discounts, separate order status and payment status (`PENDING`, `PARTIALLY_PAID`, `PAID`, `FAILED`, `REFUNDED`), manual UPI verification (never auto-marked paid by customer).
- **Self-Service Backup & Restore**: Versioned `.zip` archive (`manifest.json`, SHA-256 checksums, JSON entities, CSV reports, media metadata, excluding auth secrets), safe pre-restore snapshot, transactional restore with tenant ownership validation.
