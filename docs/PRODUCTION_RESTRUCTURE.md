# Production data and auth restructure

## Current state

The production adapter stores the entire `StoreState` as one row in
`public.rasoios_app_state.state_json`. `DomainService` reads and mutates arrays
from that state directly. Each mutation serializes the entire state and writes
it through `rasoios_save_state`. This is useful for a small prototype, but it
does not provide table-level constraints, indexes, or convenient SQL queries.

The current app has its own user/password/session implementation. Supabase Auth
is not currently used. The current super-admin identity is either configured
with `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSCODE`, or represented by a user
record and a claimed-passcode hash in the JSON state.

## Target database

The initial table design is in `database/migrations/001_normalized_schema.sql`.
It is additive and does not switch application reads/writes yet. Do not apply it
as a production cutover until the API persistence layer and auth flow have been
updated to use these tables; the current API still uses the legacy state row.

Use Supabase Auth for account identity and credentials. Keep application profile
and authorization data in public tables linked to `auth.users(id)`:

- `profiles`, `restaurants`, `restaurant_memberships`
- `branches`, `restaurant_settings`
- `subscription_plans`, `plan_entitlements`, `subscriptions`,
  `subscription_history`, `saas_payments`, `trial_eligibility`
- `menu_categories`, `menu_items`, `menu_item_variants`, `menu_item_addons`
- `dining_areas`, `restaurant_tables`, `table_qr_tokens`
- `customers`, `orders`, `order_items`, `order_status_history`, `bills`,
  `payments`, `discount_offers`
- `backup_jobs`, `audit_logs`, `support_requests`, `notifications`,
  `platform_settings`

Use foreign keys for ownership and relationships, unique constraints for such
values as normalized email, restaurant slug, per-restaurant table number, and
per-restaurant offer code, and indexes for tenant-scoped reads. Store flexible
non-query metadata in JSONB only where it is genuinely variable. Keep uploaded
images and generated ZIP archives in private Storage buckets; store their object
keys and metadata in Postgres.

The API remains the only data access path during the first production cutover.
Keep the service key server-side, validate sessions in the API, and enforce
tenant ownership in every query. Enable RLS on tenant tables as a second
boundary; do not expose service credentials to the browser.

## Account transition

Existing custom scrypt hashes cannot be imported as Supabase Auth passwords.
The reset requested for this project avoids migrating tenant accounts: provision
the configured platform administrator in Supabase Auth, link that account to a
`profiles` row with `is_platform_admin = true`, and remove other identities and
business data. Keep the same admin email/passcode from the secure Vercel
environment settings. Never copy the passcode into SQL, source files, or logs.

## Cutover and reset rules

1. Add the new schema using a versioned migration; do not edit a live database
   manually in Table Editor.
2. Deploy code that uses the new schema and confirms the platform administrator
   can sign in before enabling restaurant registration.
3. Reset only application-owned tenant/demo records and legacy state. Preserve
   the platform-admin identity and required platform defaults (plans/settings).
   Remove old tenant backup objects only after the reset has been verified.
4. Verify table counts, indexes, foreign keys, RLS status, admin sign-in,
   registration/onboarding, and tenant isolation before normal use.
5. Keep the legacy state row available only through the cutover/rollback window;
   then remove it in a separately reviewed cleanup migration.

Do not run the destructive reset against an unknown project or before the new
API is deployed. The development workspace has no Supabase credentials, so a
remote reset must be performed from an authorized deployment environment.

## Backups

Restaurant backups are manual ZIPs in the private `rasoios-backups` bucket.
Their current metadata is stored in `backupJobs` in the JSON state. A restore
validates checksums and tenant ownership and creates a pre-restore snapshot.
These ZIPs are not a scheduled platform backup. Supabase database backups cover
database data, not Storage objects, so production operations must separately
retain copies of Storage objects and verify restore procedures.

The target design stores backup metadata in `backup_jobs`, with a private
Storage object key, checksum, size, creator, kind, and timestamps. Backups must
not include credentials, password hashes, sessions, or reset/verification
tokens. The platform needs a scheduled database backup and a separate scheduled
Storage export in addition to restaurant self-service backups.
