# How RasoiOS is built

For whoever changes the code next, including you in a year.

## The big picture

```
Phone, tablet or computer (React app)
 ├─ Supabase Auth       sign in
 ├─ Supabase database   reads and simple edits   → protected by row rules
 │                      orders, bills, payments  → SQL functions
 ├─ Supabase Realtime   order changes, pushed to staff screens
 ├─ Supabase Storage    photos
 └─ Vercel /api         only work that needs the secret key
```

Three decisions explain most of the code:

1. **The database is the authority.** Prices, tax, permissions, plan limits and end dates are checked inside Postgres. The app can be wrong or hacked and the data stays right.
2. **The browser talks to Supabase directly.** This is faster, and keeps Vercel use close to zero.
3. **Download little.** Staff screens load open orders once and then receive only changes. Dashboards read daily totals. The guest menu is kept on Vercel's CDN for 30 seconds.

## Database

Tables (`0001_schema.sql`):

| Group | Tables |
|---|---|
| People | `profiles`, `platform_admins`, `memberships` |
| Restaurants | `restaurants`, `restaurant_settings` |
| Plans | `plans`, `subscriptions`, `subscription_events`, `saas_payments`, `trial_claims` |
| Menu and tables | `menu_categories`, `menu_items`, `dining_areas`, `dining_tables` (with the QR code), `offers` |
| Sales | `orders`, `bills`, `payments`, `customers`, `daily_sales` |
| Service | `service_calls` (guests calling a waiter, `0005_features_calls.sql`) |
| Platform | `backups`, `notifications`, `support_requests`, `audit_logs`, `platform_settings` |
| Server only | `private.counters`, `private.rate_limits`, `private.job_state`, `private.role_permissions`; `legacy_credentials` until clean-up |

Things worth knowing:

- Every restaurant table has `restaurant_id`, and the indexes start with it.
- **Order lines are JSON on the order**, with the name and price copied in. They are always read together, take much less room than a separate table, and never change when the menu does.
- `bills` and `payments` survive when an old order is archived.
- `orders.closed_at` is empty while an order is open. It is set when the order is served and paid, or cancelled. Staff screens load only open orders.
- Order and invoice numbers come from `private.counters`, locked per restaurant, so there are no gaps or repeats.
- Days are counted in the restaurant's own timezone.
- `plans.features` lists what a plan includes (codes in `shared/plans.ts`). The database checks them: `private.has_feature(restaurant, 'offers')`, used by functions and by the trigger on `offers`. Limits (`max_tables`, `max_staff`, `max_menu_items`) are checked by `private.enforce_limits`.
- `service_calls` are short-lived and are not part of backups. Deleting a table deletes its calls.

### Who may do what

`shared/rbac.ts` lists the permissions of each role. `private.role_permissions` in `0002_security.sql` holds the same list, and a test fails if they differ.

| Role | Can |
|---|---|
| Owner | everything, including the plan |
| Admin | everything except the plan |
| Manager | orders, kitchen, billing, menu, tables, offers, reports |
| Cashier | bills, payments, customers, reports |
| Waiter | take and serve orders |
| Chef | kitchen board |

Row rules use two helpers: `private.can_read('menu:read')` gives the restaurants where the person has that permission, and `private.can_write('menu:write')` also needs a plan that has not ended. Nothing is allowed by default: each table starts with no access, then gets only what the app uses.

### Functions

Anything with money or several steps is one SQL function, so it happens completely or not at all. The main ones:

`place_order` · `place_qr_order` · `edit_order` · `set_order_status` · `create_bill` · `record_payment` (`0003_operations.sql`)
`dashboard` · `report_summary` · `admin_*` · `run_daily_job` (`0004_reports_admin.sql`)
`call_waiter` · `get_qr_calls` · `cancel_qr_call` for guests, `answer_call` for staff (`0005_features_calls.sql`)

Live updates go to the private channel `restaurant:<id>`: event `order` for orders, `call` for guests calling.

`private.fail('message')` stops with a message that the user sees. Any other error is shown as a general message.

## Server

`server/app.ts` is the whole API:

| Route | For |
|---|---|
| `GET /api/health` | Checks the connection |
| `GET /api/menu` | Guest menu, kept by the CDN |
| `POST /api/register` | New owner account, waiting for approval |
| `POST /api/legacy-login` | First sign-in after version 1 |
| `POST /api/staff`, `/api/staff/reset-password` | Staff accounts |
| `POST /api/admin/reset-password` | Owner passwords |
| `POST /api/backups`, `/api/backups/restore` | Backups. Files go straight to Storage, so size is not limited by Vercel |
| `GET /api/cron/daily` | The nightly job |

Only files in `server/` and `scripts/` may use `adminClient()`. It skips every rule, so each route checks the person first. Never import it from `src/`.

In `server/`, `shared/` and `scripts/`, imports end in `.js` even though the files are `.ts`. Node on Vercel needs this.

## App

```
src/App.tsx        addresses, and who may open them
src/components/    ui.tsx (buttons, fields, dialogs), charts, order pieces, image picker
src/features/      public, auth, workspace, guest, admin: one file per screen
src/lib/           supabase, session, live (orders), data (loading and saving), cart, media, print
```

- Read with `useQuery`, change with `useAction` from `lib/data.ts`. It shows the result and refreshes the lists you name.
- `useWorkspace()` gives the restaurant, `can('permission')`, `has('feature')` and `readOnly`.
- `useLive()` gives open orders and open guest calls. Do not open a second live connection.
- A screen the plan does not include shows `<Upgrade feature="…" />` (`components/Upgrade.tsx`); a single option shows `<PlanLock feature="…" />`.
- Each area of the app is downloaded only when opened.

**Photos** are cropped by the person first (`components/ImageCrop.tsx`: drag, pinch, scroll or slider, in a circle for faces and a rounded square for dishes and logos), then made smaller in the browser before upload (`lib/media.ts`): menu 640 px, at most 60 KB, plus a small copy; profile 256 px, 15 KB; logo 320 px, 20 KB. Each upload has a new name, so browsers can keep it for a year. Unused files are removed by the daily job.

## How to

### Add a column or table

1. Make the next file, such as `supabase/migrations/0006_table_notes.sql`. **Never edit a file that has already been run.**
2. Write the change, and for a new table also `enable row level security`, the grants and the rules. Copy the pattern from `0002_security.sql`.
3. Give new required columns a `default`. Otherwise older backups cannot be restored.
4. New restaurant tables also belong in `export_restaurant`, `import_restaurant` and `clear_restaurant`, or backups will miss them. Re-create those functions in the new file with `create or replace`.
5. Add the type to `shared/types.ts`, then run `npm test`. The tests run every file in order.
6. Run the file in Supabase, then deploy the code.

### Add a screen

1. Make `src/features/workspace/Thing.tsx`.
2. Add it to `nav.ts` (address, name, icon, permission) and to `SCREENS` in `Shell.tsx`. The menu, search and access follow from that.

### Add a permission

Add it in `shared/rbac.ts`, and insert the same rows into `private.role_permissions` in a new migration.

### Add a plan feature

1. Add it to `FEATURES` in `shared/plans.ts`.
2. In a new migration, replace the `plans_known_features` check with the longer list, and switch it on for the plans that should have it. A test fails if the two lists differ.
3. Check it where it matters: `private.has_feature` in SQL, and `has('code')` with `Upgrade` or `PlanLock` on screen. The screen alone is not enough.

### QR card designs

`lib/qrCards.ts` makes each design as plain HTML. The same code draws the preview and the A4 sheets, so they always match. To add a design, add it to `TEMPLATES` with its card size and cards per page, and a `case` in `card()`. The chosen design is saved in `restaurant_settings.qr_design`.

## Growing

| Size | What to change | Code |
|---|---|---|
| 10 to 20 restaurants | Nothing | none |
| A free limit is near | Supabase Pro | none |
| Many photo views | CDN in front of the `media` bucket, `VITE_MEDIA_BASE_URL` | none |
| Hundreds of restaurants | Larger Supabase compute, and split `orders` by month | one migration |
| Online payments | A payment provider that calls a new `/api` route, which then calls `record_payment` or `admin_record_subscription` | one route |
| Email | Set up SMTP in Supabase Auth, then password reset by email can replace temporary passwords | small |

Moving away from Supabase stays possible: it is ordinary Postgres, and the rules are in the SQL files.

## Tests

`npm test` runs the real SQL files on Postgres inside Node. It covers separation between restaurants for every table, each role, prices and tax, repeated orders, plan limits and features, guests calling a waiter, trials, reports across days, backups and the move from version 1.

It does not cover Supabase's own services (sign-in, storage, live connections), Vercel, or two people writing at the very same moment. Check the first three with the list in [SETUP.md](SETUP.md), part 7.
