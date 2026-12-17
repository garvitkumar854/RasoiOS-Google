# Security Model - RasoiOS

## Data access
- The browser never connects to Supabase. Only the API server does, using the **service-role / secret key** (server environment variable only).
- `rasoios_app_state` has Row Level Security **enabled with no policies**, and `rasoios_save_state` is executable only by `service_role`; the public anon/publishable key can neither read nor write. The `rasoios-backups` bucket is private.
- Tenant isolation is enforced in the API layer (see ARCHITECTURE.md), not by database RLS.

## Authentication & sessions
- Passwords: salted `crypto.scrypt`, constant-time comparison.
- Session tokens: random, stored only as SHA-256 hashes; delivered as HttpOnly cookie or Bearer token.
- Cookie-authenticated writes require the `X-Requested-With: RasoiOS-Client` header or a matching `Origin` (CSRF protection).

## Super Admin
- Sign-in uses `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSCODE` from the server environment.
- On a deployed server (production / Vercel) these variables are **required**. The "first visit claims admin" shortcut works on a local development machine only.
- Every admin action is written to the audit log. Admins do not browse a restaurant's orders or customers.

## Money
- Prices, GST, discounts and totals are always computed on the server with `decimal.js`.
- A customer pressing "I have paid" never marks a bill paid; staff must verify UPI payments.

## Backups
- Backup ZIPs exclude password hashes, tokens and sessions; each file is checksummed (SHA-256).
- Restore rejects archives from another restaurant and automatically takes a pre-restore snapshot first.
