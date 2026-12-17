# RasoiOS — Quick & Complete Setup Guide

This guide explains how RasoiOS is structured, how to run it locally on your PC, how to integrate Supabase, and how to deploy it on Vercel with zero errors.

---

## 1. Why Was It "Multi-Project" & How We Fixed It

### Why Vercel Showed Multi-Project / Services Mode
Earlier, the repository had an extra subfolder (`apps/web`) with its own `package.json`. When Vercel saw **two** `package.json` files in the same repository, it assumed you were running a complex microservices monorepo and suggested the "Vercel Services" configuration with internal bindings and port routing.

### The Fix
We removed the redundant `apps/web` folder and unified everything into a **single, clean full-stack project**:
- **Frontend**: High-performance React SPA built with Vite (`src/`).
- **Backend API**: Modular multi-tenant Express REST API (`apps/api/` and `api/index.ts`).
- **Single `vercel.json`**: Standard 1-click Vercel deployment with zero service-binding headaches.

---

## 2. Instant Direct Sign-In (Zero Friction)

You can sign in directly without typing or manual email verification:

### A. 1-Click Direct Demo Logins (`/login`)
Visit `http://localhost:3000/login` and click any of the 4 direct buttons:
| Role | Email | Password | What You Can Access |
|---|---|---|---|
| **Tenant A Owner** | `owner@spicecourtyard.in` | `DemoPass@2026` | Full restaurant workspace (Spice Courtyard) |
| **Tenant B Owner** | `owner@dakshincoastal.in` | `DemoPass@2026` | Isolated second restaurant (Dakshin Coastal) |
| **Tenant A Waiter** | `waiter@spicecourtyard.in` | `DemoPass@2026` | Waiter POS & table ordering floor view |
| **Tenant A Chef** | `chef@spicecourtyard.in` | `DemoPass@2026` | Real-time Kitchen Display System (KDS) |

### B. Direct Sign-In on Registration (`/register`)
When you register a new restaurant owner at `/register`, your account is **automatically verified and signed in directly** into the restaurant setup wizard (`/onboarding`). No email verification code is required.

### C. Direct Super Admin Sign-In (`/admin`)
Visit `http://localhost:3000/admin`.
Click **"Auto-fill Suggested Admin Credentials"** (`admin@rasoios.in` / `AdminPass@2026`) and click submit to access platform governance, tenant accounts, and subscription plans.

---

## 3. Supabase Database Integration (Free Tier)

RasoiOS runs locally with its built-in local store (`data/rasoios-dev-store.json`), but for cloud storage and Vercel production, connect free Supabase:

### Step 1: Create Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a free project (recommended region: **Mumbai `ap-south-1`**).
2. Save your database password.

### Step 2: Run the One-Click SQL Setup
1. In Supabase Dashboard, open **SQL Editor → New Query**.
2. Copy and paste the entire content of `database/supabase_setup.sql`.
3. Click **Run**.
   *(Expected output: `Success. No rows returned`)*.
   This creates:
   - `rasoios_app_state` (atomic runtime persistence table)
   - Core tenant tables (`restaurants`, `menu_items`, `orders`, `bills`, `payments`, etc.)
   - PostgreSQL Row Level Security (RLS) policies isolating tenants
   - Media and backup storage buckets (`rasoios-media`, `rasoios-backups`)

### Step 3: Copy Your Supabase Keys
Go to **Project Settings → API** and copy:
- **Project URL** → `SUPABASE_URL`
- **anon public key** → `SUPABASE_ANON_KEY`
- **service_role secret key** → `SUPABASE_SERVICE_ROLE_KEY`

---

## 4. Run on Your PC (Windows PowerShell / Mac / Linux)

### Step 1: Clone or Open Project Folder
Open PowerShell or your terminal inside the project directory:
```powershell
cd E:\03_Development\Projects\RasoiOS-Google
```

### Step 2: Install Dependencies
```powershell
npm install
```

### Step 3: Create `.env` File
Copy `.env.example`:
- **Windows PowerShell**: `Copy-Item .env.example .env`
- **macOS / Linux**: `cp .env.example .env`

Generate a 64-character session secret:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in your `.env`:
```env
APP_URL="http://localhost:3000"

# Supabase Keys (from Section 3)
SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
SUPABASE_ANON_KEY="your_anon_key"
SUPABASE_SERVICE_ROLE_KEY="your_service_role_key"

# Server Secrets
SESSION_SECRET="your_generated_secret_string"
SUPER_ADMIN_EMAIL="admin@yourdomain.com"
SUPER_ADMIN_PASSCODE="AdminPass@2026"
ALLOW_DEMO_SEED=true
```

### Step 4: Start Development Server
```powershell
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

### Step 5: Test in Your Browser
Open:
- `http://localhost:3000` → Landing page
- `http://localhost:3000/login` → Direct 1-click logins
- `http://localhost:3000/api/health` → Shows `"databaseReachable": true`

To run automated checks:
```powershell
npm test        # All 5 security & domain tests pass
npm run lint    # TypeScript check (0 errors)
npm run build   # Production build to dist/
```

---

## 5. Deploy to Vercel (1-Click Deployment)

Because the project is now a single unified repository, Vercel deploys it effortlessly:

1. Push your project to GitHub:
   ```bash
   git init
   git add .
   git commit -m "RasoiOS unified single-project setup"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin main
   ```
2. In [vercel.com](https://vercel.com):
   - Click **Add New → Project**.
   - Import your GitHub repository.
   - Framework Preset: **Vite** (leave build command and output directory as default).
3. Under **Environment Variables**, add:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SESSION_SECRET`
   - `SUPER_ADMIN_EMAIL`
   - `SUPER_ADMIN_PASSCODE`
   - `APP_URL` (set to `https://your-app.vercel.app` after deployment)
   - `ALLOW_DEMO_SEED="true"` (or `false` for a blank slate)
4. Click **Deploy**.

After 1–2 minutes, open your live URL:
`https://your-app.vercel.app/api/health`

You will see:
```json
{
  "ok": true,
  "adapter": "supabase",
  "supabaseConfigured": true,
  "supabaseAdminConnected": true,
  "databaseReachable": true,
  "setupPending": false
}
```
All routes (`/`, `/login`, `/register`, `/admin`, `/app/*`, and `/api/*`) are now live on your domain.
