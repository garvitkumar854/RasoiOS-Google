# Setup

Follow the parts in order. If you already run version 1, do all of them. For a brand new install, skip part 5.

| Part | Where |
|---|---|
| 1. Database | Supabase dashboard |
| 2. Supabase settings | Supabase dashboard |
| 3. Run it on your computer | Your computer |
| 4. Create your admin account | Your computer |
| 5. Move version 1 data | Your computer |
| 6. Deploy | Vercel |
| 7. Check before opening | Browser |
| 8. Clean up later | After a few weeks |

Button names in the Supabase and Vercel dashboards change from time to time. If one looks different, look for the closest name.

### Already running version 2?

You only need the newest pieces:

1. In Supabase → **SQL Editor**, run `supabase/migrations/0005_features_calls.sql` once. It adds plan features, the call-waiter button and QR card designs.
2. On your computer, run `npm install`. The fonts changed, so new packages are needed.
3. Deploy as usual (part 6), then go through the new items at the end of part 7.

## 1. Database

You can use the same Supabase project as version 1. The new tables sit beside the old one, and version 1 keeps working.

1. If version 1 has live data, save a copy of it first. Open **SQL Editor**, paste this and press **Run**:

   ```sql
   create schema if not exists legacy_unused;
   create table legacy_unused.app_state_copy as select * from public.rasoios_app_state;
   ```

2. In the SQL Editor, open a new query, paste the whole of `supabase/migrations/0001_schema.sql` and press **Run**. Supabase may warn that the query makes destructive changes. That is expected: the script moves unused tables from very old builds into `legacy_unused`. It does not touch `rasoios_app_state`.
3. Do the same with `0002_security.sql`, `0003_operations.sql`, `0004_reports_admin.sql` and `0005_features_calls.sql`, in that order.

**You should see** "Success. No rows returned" five times, and new tables such as `restaurants` and `orders` in **Table Editor**.

Each file runs completely or not at all. If one fails, nothing from it was saved: fix the cause and run that file again. Never run a file that already succeeded.

## 2. Supabase settings

1. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Keep the **Email** provider on. New accounts are made by the app's own server, where you approve them, so this closes the side door.
2. **Realtime → Settings**: turn **off** "Allow public access". Live orders use private channels only.
3. **Authentication → Attack Protection** (optional): leaked password protection needs a paid plan. Captcha must stay off, because the app does not send a captcha answer.

## 3. Run it on your computer

Needs [Node.js](https://nodejs.org) 22.22 or newer.

1. In the project folder:

   ```
   npm install
   ```

2. Copy `.env.example` to a new file named `.env` and fill it in:

   | Name | Where to find it |
   |---|---|
   | `VITE_SUPABASE_URL` | Supabase → Project Settings → Data API → Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → Publishable key |
   | `SUPABASE_SECRET_KEY` | Project Settings → API Keys → Secret key |
   | `CRON_SECRET` | Make up a long random text |

   The older `anon` and `service_role` keys also work in the second and third place.

3. Start it:

   ```
   npm run dev
   ```

**You should see** the website at http://localhost:3000, with prices on `/pricing`. Open http://localhost:3000/api/health: it should say `"database":"connected"`.

> `.env` now points at your real database. Anything you do locally is real. For experiments, make a second free Supabase project and repeat parts 1 and 2 there.

## 4. Create your admin account

```
npm run admin:create -- you@example.com
```

It asks for a password. Then sign in at `/login` and open `/admin`.

In **Admin → Platform**, write how restaurants should pay you, and your support email and phone. Owners see this after they choose a paid plan.

This is the only way to become an admin. Nobody can sign up as one.

## 5. Move version 1 data

Restaurants, menus, tables, orders, bills, payments, staff and images all move. People keep their passwords, and **printed QR codes keep working** if the website address stays the same.

1. Practise first. This writes nothing:

   ```
   npm run migrate:v1 -- --dry-run
   ```

   Check that the number of restaurants, orders and bills looks right. Lines starting with `!` are things to know about.

2. Choose a quiet hour when every restaurant is closed, and tell them. Orders taken in version 1 after the next step will not be moved.

3. Move the data:

   ```
   npm run migrate:v1
   ```

**You should see** `OK` beside every restaurant and "Every count and money total matches version 1." If you see `MISMATCH` or `Stopped`, do not go live. Version 1 is untouched and still running, so there is no hurry.

You can run it again. It replaces what it copied before, and it refuses once a restaurant has taken version 2 orders.

Good to know:

- Restaurants whose plan had already run out are not locked out on the first day. They get 7 more days and show as ending soon in `/admin`.
- Backup ZIP files made by version 1 cannot be restored in version 2. Keep them for your records.

## 6. Deploy

1. In Vercel, open your project → **Settings → Environment Variables**. Add the four names from part 3, for **Production** and **Preview**. Mark `SUPABASE_SECRET_KEY` and `CRON_SECRET` as sensitive. Leave the version 1 variables there for now, in case you need to go back.
2. In **Settings → Build and Deployment**, choose Node.js **22.x** or newer, and clear any custom build command or output folder left from version 1. `vercel.json` sets everything else.
3. Push the code to a branch, not to `main`. Vercel makes a preview address.
4. Open `/api/health` on the preview address. It should say `connected`. Try the checks in part 7. Vercel may ask for your Vercel sign-in on preview addresses, on the phone too.
5. Do the real move (part 5, step 3), then merge the branch to `main`. That puts version 2 live.

No GitHub? Use `npx vercel` for a preview and `npx vercel --prod` to go live.

**Check the daily job.** Under **Settings → Cron Jobs** you should see `/api/cron/daily`. Press **Run** once. In `/admin`, the warning about the daily job should go away.

**Before you charge restaurants:** to my understanding, Vercel's free Hobby plan is for personal, non-commercial use. Read the current terms and decide whether you need Pro.

### Going back to version 1

In Vercel → **Deployments**, find the last version 1 deployment and choose **Instant Rollback** (or **Promote to Production**). Version 1 finds its data exactly as it was. Orders taken in version 2 will not be in it.

## 7. Check before opening

Use a test restaurant, on a real phone and a computer. Some of this could only be tested against a stand-in for Supabase, so please do not skip it.

- [ ] Create an account at `/register`, approve it in `/admin`, sign in and set up a restaurant
- [ ] Add a menu item with a photo, and see the photo on the menu
- [ ] Add a table, then scan its QR code with a phone
- [ ] Open **Kitchen** on the computer. Order from the phone. The order appears within a second or two, with a sound if sound is on
- [ ] Move the order to ready, then served, and watch it change on the phone
- [ ] Make the bill, take a payment and print a receipt
- [ ] Add a waiter account and sign in with it
- [ ] Make a backup and download it
- [ ] After moving from version 1: an old owner signs in with their old password, and an old printed QR code opens the right table
- [ ] On the phone, tap **Call waiter** and choose "Ask for the bill". The computer chimes and the table glows. Press **On my way**: within about 15 seconds the phone says "On the way"
- [ ] Upload a logo: the crop window opens, you can drag and zoom, and the saved logo shows the part you chose
- [ ] Tables → **QR cards**: try two designs, print one page (or save it as PDF) and scan a printed code

If the kitchen does not update by itself, look at **Live** at the top of the screen and see "Common problems" in [OPERATIONS.md](OPERATIONS.md).

## 8. Clean up later

After two or three weeks without problems:

1. In Vercel, delete the version 1 variables: `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSCODE` and `ALLOW_DEMO_SEED`.
2. See who has not signed in since the move:

   ```sql
   select p.email from legacy_credentials l join profiles p on p.id = l.user_id;
   ```

   When this list is empty, or you are happy to give those people a new password, continue.
3. Delete `scripts/migrate-v1.ts`, `scripts/v1-transform.ts`, `tests/migration.test.ts`, `tests/fixtures/`, `server/legacyPassword.ts` and the `migrate:v1` line in `package.json`.
4. In `server/app.ts`, delete `legacyLogin`, its import and its `case` line, and the `legacy_credentials` line in `setTemporaryPassword`. In `scripts/create-admin.ts`, delete the `legacy_credentials` line. In `tests/database.test.ts`, delete the line that mentions `legacy_credentials`. In `src/lib/session.tsx`, let `signIn` show "Incorrect email or password." straight after the first try.
5. Add the next migration file, such as `supabase/migrations/0006_remove_legacy.sql`, and run it. Keep the old data until you are sure:

   ```sql
   drop table public.legacy_credentials;
   -- drop table public.rasoios_app_state;        -- version 1 data, gone for good
   -- drop schema legacy_unused cascade;          -- copies and very old tables, gone for good
   ```

   Run `npm run lint` and `npm test` afterwards.
