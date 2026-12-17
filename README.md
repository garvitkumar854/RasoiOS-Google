# RasoiOS — Multi-Tenant Restaurant Management SaaS

RasoiOS is a multi-tenant Restaurant SaaS platform built for dine-in QR ordering, Waiter POS, Kitchen Display System (KDS), GST billing, UPI/Cash/Card settlement, self-service ZIP backups/restores, and Super Admin governance.

---

## 1. Supabase Database Setup (Do This First)

1. Create a free project at [supabase.com](https://supabase.com) (recommended region: Mumbai `ap-south-1`).
2. Open **SQL Editor → New Query**, paste the entire contents of `database/supabase_setup.sql`, and click **Run**.
   - Expected output in Supabase SQL Editor: `Success. No rows returned`.
3. Open **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public key** → `SUPABASE_ANON_KEY`
   - **service_role secret key** → `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Manual Setup on Your Windows / Mac / Linux PC

### Step A: Configure `.env`
Copy `.env.example` to `.env`:
- **Windows PowerShell**: `Copy-Item .env.example .env`
- **macOS / Linux**: `cp .env.example .env`

Generate a random `SESSION_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in `.env`:
```env
APP_URL="http://localhost:3000"
SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
SUPABASE_ANON_KEY="your_anon_key"
SUPABASE_SERVICE_ROLE_KEY="your_service_role_key"
SESSION_SECRET="your_64_char_generated_hex"
SUPER_ADMIN_EMAIL="admin@yourdomain.com"
SUPER_ADMIN_PASSCODE="YourStrongPasscode123"
ALLOW_DEMO_SEED=true
```
*(Set `ALLOW_DEMO_SEED=false` in production if you do not want sample restaurants seeded.)*

### Step B: Install Dependencies & Run Locally
```bash
npm install
npm run dev
```

**Expected terminal output:**
```text
============================================================
RasoiOS Server Ready
Local App:      http://localhost:3000
Health Check:   http://localhost:3000/api/health
Sign In:        http://localhost:3000/login
Register:       http://localhost:3000/register
Super Admin:    http://localhost:3000/admin
Environment:    development
Storage:        Supabase PostgreSQL connected (rasoios_app_state OK)
Demo Accounts:  Enabled (owner@spicecourtyard.in / DemoPass@2026)
============================================================
```

### Step C: Run Tests & Production Build Check
```bash
npm test
npm run lint
npm run build
```

To test the production bundle locally on your PC:
```bash
npm start
```

---

## 3. GitHub + Vercel Multi-Service Deployment

This repository is configured for **Vercel Services** (multi-service deployment under a single domain and project):

### Defined Services & Bindings
1. **`app` (`root: "."`, `framework: "vite"`)**:
   - The primary public service receiving `/(.*)` requests.
   - Built with Vite and includes `/api` serverless Express functions.
   - Declares a runtime binding to `web` via `WEB_SERVICE_URL`.
2. **`web` (`root: "apps/web"`, `framework: "nextjs"`)**:
   - Next.js service in `apps/web`.
   - Internal service by default (receives internal service calls).
   - Declares a runtime binding to `app` via `APP_SERVICE_URL`.
   - Proxies `/api/*` to `APP_SERVICE_URL` and queries `/api/health` in Server Components.

### Deployment Steps
1. Push your folder to GitHub (`.env` and `data/` are excluded by `.gitignore`):
   ```bash
   git init
   git add .
   git commit -m "Initial RasoiOS setup with Vercel Services"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin main
   ```
2. Open [vercel.com](https://vercel.com) → **Add New → Project** → import your GitHub repo.
3. Vercel automatically detects `vercel.json` with multi-services (`app` and `web`).
4. Add these **Environment Variables** in Vercel Project Settings:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SESSION_SECRET`
   - `SUPER_ADMIN_EMAIL`
   - `SUPER_ADMIN_PASSCODE`
   - `APP_URL` *(your `https://your-project.vercel.app` domain)*
   - `ALLOW_DEMO_SEED` (`false` for clean production, or `true` for demo restaurants)
5. Click **Deploy**. Both services build and deploy together with shared routing and injected bindings.
6. Verify your deployment:
   - `https://your-project.vercel.app/api/health`
   - `https://your-project.vercel.app/api/services/status`

To run and test both services together locally with Vercel CLI:
```bash
vercel dev
```
