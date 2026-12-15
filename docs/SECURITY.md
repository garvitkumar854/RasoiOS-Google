# Security & Multi-Tenant Isolation — RasoiOS

## 1. Fundamental Tenant Isolation Contract
- **No Client-Supplied `restaurant_id` Trust**: Authenticated routes derive `restaurant_id` exclusively from the verified session + `restaurant_memberships` lookup on the backend.
- **Public Customer Routes**: Derive `restaurant_id` and `table_id` solely by looking up the cryptographic `table_qr_tokens.token` where `is_active = true` and `restaurant.status = 'ACTIVE'`. Sequential table numbers are never accepted as authorization.
- **Role-Based Access Control (RBAC)**: Every endpoint enforces server-side permission checks (`OWNER`, `RESTAURANT_ADMIN`, `MANAGER`, `CASHIER`, `WAITER`, `CHEF`).

## 2. PostgreSQL Row Level Security (RLS) Strategy for NestJS
1. **Non-Privileged Runtime Role**: NestJS connects as `rasoi_app_user` (never `postgres` or `BYPASSRLS` service role for tenant operations).
2. **Transaction-Scoped Context**: For every tenant request, NestJS opens a Prisma `$transaction` and executes:
   ```sql
   SELECT set_config('app.current_restaurant_id', $1, true);
   SELECT set_config('app.current_user_id', $2, true);
   SELECT set_config('app.is_super_admin', 'false', true);
   ```
   Using `is_local = true` (`SET LOCAL`) guarantees the setting is automatically cleared when the transaction commits or rolls back, making connection pooling (PgBouncer/Supavisor) completely safe.
3. **Strict Policies**: Every tenant table enables `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with policies verifying `restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::uuid`.

## 3. Financial & Payment Security
- Prices, tax rates, discounts, and totals are always queried from authorized database records on the backend.
- Customer UPI screens display the restaurant's own uploaded UPI QR image; clicking "I have paid" never marks a bill paid. Staff verification is mandatory.
- SaaS subscription revenue is stored in `saas_payment_records`, strictly isolated from restaurant customer `payments`.

## 4. Super Admin Governance
- Super Admin has no unrestricted view of individual restaurants' orders, customer lists, or bills.
- Every administrative action (trial extension, suspension, manual activation, deletion, notification) writes an immutable row to `audit_logs`.

## 5. Upload, Backup & Session Protections
- Passwords hashed with salted `crypto.scrypt` (`timingSafeEqual` verification).
- Session tokens hashed with SHA-256 at rest; authenticated mutations enforce `Authorization: Bearer` or `Origin`/custom-header CSRF validation.
- Backup archives exclude `password_hash`, `verification_token`, and session credentials; restore strictly rejects archives belonging to another `restaurant_id` without explicit owner-authorized migration rules and never executes user-supplied SQL.
