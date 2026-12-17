# RasoiOS - Setup Guide (simple steps)

Follow the parts in order. **Part 1 (Supabase) is needed once.** Then do Part 2 (your PC) and/or Part 3 (Vercel).

---

## What does RasoiOS use from Supabase?

Only **two** things, and only from the server (your browser never talks to Supabase):

| Supabase feature | What RasoiOS stores there | Name |
|---|---|---|
| **Database (Postgres)** | All app data (users, restaurants, menu, orders, bills...) as one JSON document | table `rasoios_app_state` + function `rasoios_save_state` |
| **Storage** | Restaurant backup `.zip` files | private bucket `rasoios-backups` |

RasoiOS does **not** use Supabase Auth, Realtime, Edge Functions, the `anon`/publishable key, or `DATABASE_URL`.
You can ignore the `POSTGRES_*`, `*_ANON_KEY`, `*_PUBLISHABLE_KEY` and `SUPABASE_JWT_SECRET` variables that the Vercel integration adds.

The `.sql` script in Part 1 creates everything. You do not create tables by hand.

---

## Part 1 - Prepare Supabase (once)

1. Open your Supabase project (Dashboard).
2. Left menu -> **SQL Editor** -> **New query**.
3. Open the file `database/supabase_setup.sql` from this project, copy **everything**, paste it in the editor, click **Run**.
4. You should see **Success. No rows returned.**
5. Check: left menu -> **Table Editor** shows `rasoios_app_state`; left menu -> **Storage** shows bucket `rasoios-backups`.

You can run the script again any time; it will not delete data.

> If you ran an *older* version of this project's SQL, it created extra tables (`users`, `orders`, `payments`...) and a `rasoios-media` bucket that were never used. They are harmless. The end of the script has an optional commented block to remove them.

---

## Part 2 - Run on your PC

1. Install Node.js 20 or newer (https://nodejs.org).
2. Open a terminal in the project folder and run:
   ```bash
   npm install
   ```
3. Create your settings file:
   - Windows PowerShell: `Copy-Item .env.example .env`
   - Mac / Linux: `cp .env.example .env`
4. Open `.env`.
   - **Quick test without Supabase:** leave the two `SUPABASE_` lines empty. Data is kept in a local file `data/rasoios-dev-store.json`. Set `ALLOW_DEMO_SEED=true` to get demo restaurants.
   - **With Supabase:** fill them in (get the values from *Project Settings -> API* in Supabase):
     ```env
     SUPABASE_URL="https://YOUR-PROJECT-REF.supabase.co"
     SUPABASE_SERVICE_ROLE_KEY="the secret / service_role key"
     ```
     Use the **secret** key, never the public one. Never put it in front-end code or share it.
   - Optional super admin for `/admin` (on your PC you may skip it and "claim" admin on first visit):
     ```env
     SUPER_ADMIN_EMAIL="you@example.com"
     SUPER_ADMIN_PASSCODE="a-strong-passcode"
     ```
5. Start:
   ```bash
   npm run dev
   ```
6. The terminal prints a status box. The **Storage:** line tells you what is used:
   - `Local file ...` -> not using Supabase (fine for testing)
   - `Supabase connected (database + backup storage OK)` -> working
   - `Supabase connected, BUT setup is missing` -> do Part 1 step 3
   - `Supabase ERROR ...` -> check URL/key
7. Open http://localhost:3000 and http://localhost:3000/api/health.

Extra checks: `npm test`, `npm run lint`, `npm run build`.

### Reset app data but keep the platform Super Admin

Run this only when you intentionally want to remove every restaurant, tenant
user, order, payment, support record, audit entry, and restaurant backup from
the connected Supabase project. It preserves the platform admin, subscription
plans, and platform settings; it clears sessions, so the admin must sign in
again. It does not modify Supabase Auth users because this app currently uses
its own user records, not Supabase Auth.

1. Stop app traffic or put the deployment in maintenance mode.
2. In the project folder, create `.env` from `.env.example`. Put the Supabase URL
   and server secret for the **same project** you intend to reset in it. Also set
   `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSCODE` to the admin credentials you
   want to keep. `.env` is git-ignored; never commit or share it.
3. Run this command in PowerShell, replacing the URL with that project's URL:
   ```bash
   npm run data:reset -- --confirm-reset=https://YOUR_PROJECT_REF.supabase.co
   ```
   For the project URL shown in your message, the command is:
   ```bash
   npm run data:reset -- --confirm-reset=https://lhyjhpepopmzgggqvpmw.supabase.co
   ```
4. Confirm the printed project ref is `lhyjhpepopmzgggqvpmw`. After it completes,
   sign in again at `/admin` and check `/api/health`.

The script uses compare-and-swap against the current database version and will
stop if state changed while it was running. It empties `rasoios-backups` after
the app state reset. Keep the Vercel environment variables intact. This clears
data from the app's current database format. The app still uses the
`rasoios_app_state` JSON row; this command does not convert it to relational
tables or switch authentication to Supabase Auth.

---

## Part 3 - Deploy on Vercel

You said you already connected Vercel and Supabase using Vercel's built-in dialog. Good - that already created the Supabase variables for you.

1. **Push the project to GitHub** (the `.env` file and `data/` folder are ignored automatically):
   ```bash
   git init
   git add .
   git commit -m "RasoiOS"
   git branch -M main
   git remote add origin https://github.com/YOUR_USER/YOUR_REPO.git
   git push -u origin main
   ```
2. Vercel -> **Add New -> Project** -> import the repository.
   - Framework Preset: **Vite** (it is detected automatically; `vercel.json` already sets build command, output folder, API route and the Mumbai region).
   - Do not change *Root Directory* (keep `./`).
3. **Check the Supabase variables** (Project -> *Settings -> Environment Variables*). You need **one** URL and **one** secret key. Any of these names work:
   - URL: `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`)
   - Secret key: `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`)

   Make sure they are enabled for **Production** (tick Preview too if you want preview deployments to work).
   If they are missing, add them by hand with the values from Supabase *Project Settings -> API*.
4. **Add these two variables yourself** (the integration does not know them):

   | Name | Value |
   |---|---|
   | `SUPER_ADMIN_EMAIL` | your admin email |
   | `SUPER_ADMIN_PASSCODE` | a long strong passcode |

   Optional: `ALLOW_DEMO_SEED` = `true` only if you want demo restaurants; otherwise leave it out (default is off).
5. Click **Deploy** (or, if you changed variables later: *Deployments -> ... -> Redeploy*. Variable changes only apply to **new** deployments).
6. Open `https://YOUR-APP.vercel.app/api/health`. Expected:
   ```json
   { "ok": true, "storage": "supabase", "supabaseConfigured": true,
     "databaseReachable": true, "setupPending": false, "syncError": null,
     "superAdminConfigured": true }
   ```
7. Open `https://YOUR-APP.vercel.app/admin` and sign in with your super admin email/passcode.
8. Register a test restaurant at `/register`, create a backup under *Backups*, and confirm a file appears in Supabase -> Storage -> `rasoios-backups`.

### Reading /api/health

| Field | Meaning | If it is wrong |
|---|---|---|
| `storage` | `supabase` = cloud, `local-file` = your PC file | On Vercel it must be `supabase`. If not, the URL/secret key variables are missing -> step 3 |
| `databaseReachable` | Server can reach Supabase | Wrong URL/key, or the Supabase project is paused (free projects pause after about a week of no use; click *Restore* in Supabase) |
| `setupPending` | `true` = SQL script not run | Run Part 1 |
| `superAdminConfigured` | `/admin` login is ready | Add the two admin variables (step 4) and redeploy |
| `syncError` | Last storage error text | Read it - it names the problem |

---

## Common problems

| Problem | Fix |
|---|---|
| `/api/health` shows `"storage": "local-file"` on Vercel | Supabase URL / secret key not visible to the deployment. Add them, enable Production, Redeploy. Data stored in `local-file` mode on Vercel is **lost** between requests - never use it in production. |
| `setupPending: true` | Run `database/supabase_setup.sql` (Part 1). |
| "Could not save to the database" / 503 | Supabase paused, wrong key, or setup missing - see `syncError` in `/api/health`. |
| `/admin` says "Super Admin is not configured" | Add `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSCODE` on Vercel, Redeploy. |
| Kitchen screen (KDS) updates every few seconds, not instantly | Normal on Vercel: serverless cannot keep live connections, so the screen polls. Locally it is instant. |
| A save shows "changed by someone else, retry" | Two people saved in the same instant. The app retries by itself; if you ever see it, just press the button again. |
| Preview deployments change real data | All deployments with the same Supabase variables use the **same** database. Use a separate Supabase project for Preview if you need isolation. |
