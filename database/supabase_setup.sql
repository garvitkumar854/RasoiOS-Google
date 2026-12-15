-- RasoiOS One-Click Supabase Setup SQL
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to re-run (idempotent).

-- 1. Non-superuser application role for strict Row Level Security (RLS)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rasoi_app_user') THEN
    CREATE ROLE rasoi_app_user NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION app_current_restaurant_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.current_restaurant_id', true), '');
$$ LANGUAGE sql STABLE;

-- 2. Primary atomic runtime state table (backend service_role only; locked against anon/authenticated)
CREATE TABLE IF NOT EXISTS rasoios_app_state (
  id TEXT PRIMARY KEY,
  state_json JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE rasoios_app_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE rasoios_app_state FORCE ROW LEVEL SECURITY;

-- 3. Core SaaS & Multi-Tenant Relational Tables
CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  monthly_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  yearly_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  trial_days INTEGER NOT NULL DEFAULT 14,
  is_free BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  normalized_email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  email_verified_at TIMESTAMPTZ,
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trial_eligibility (
  normalized_email_hash TEXT PRIMARY KEY,
  trial_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  first_restaurant_id TEXT NOT NULL,
  retention_until TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  business_email TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'India',
  gstin TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_categories (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hindi_name TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_menu_categories_restaurant ON menu_categories(restaurant_id);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hindi_name TEXT,
  description TEXT,
  price_inr NUMERIC(10, 2) NOT NULL,
  is_veg BOOLEAN NOT NULL DEFAULT TRUE,
  spice_level TEXT NOT NULL DEFAULT 'MEDIUM',
  is_bestseller BOOLEAN NOT NULL DEFAULT FALSE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  out_of_stock BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant ON menu_items(restaurant_id, category_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  guest_name TEXT,
  guest_phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_status ON orders(restaurant_id, status, created_at);

CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  bill_number TEXT NOT NULL,
  subtotal_inr NUMERIC(12, 2) NOT NULL,
  discount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  service_charge_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_payable_inr NUMERIC(12, 2) NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bills_restaurant ON bills(restaurant_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  bill_id TEXT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  amount_inr NUMERIC(12, 2) NOT NULL,
  reference_id TEXT,
  status TEXT NOT NULL DEFAULT 'PAID',
  verified_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_restaurant ON payments(restaurant_id, bill_id);

-- 4. Enable & FORCE Row Level Security on tenant tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

ALTER TABLE trial_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_eligibility FORCE ROW LEVEL SECURITY;

ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants FORCE ROW LEVEL SECURITY;

ALTER TABLE menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_categories FORCE ROW LEVEL SECURITY;

ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items FORCE ROW LEVEL SECURITY;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills FORCE ROW LEVEL SECURITY;

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_categories ON menu_categories;
CREATE POLICY tenant_isolation_categories ON menu_categories
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

DROP POLICY IF EXISTS tenant_isolation_items ON menu_items;
CREATE POLICY tenant_isolation_items ON menu_items
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

DROP POLICY IF EXISTS tenant_isolation_orders ON orders;
CREATE POLICY tenant_isolation_orders ON orders
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

DROP POLICY IF EXISTS tenant_isolation_bills ON bills;
CREATE POLICY tenant_isolation_bills ON bills
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

DROP POLICY IF EXISTS tenant_isolation_payments ON payments;
CREATE POLICY tenant_isolation_payments ON payments
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

-- 5. Storage Buckets for restaurant branding/menu media & tenant backups
INSERT INTO storage.buckets (id, name, public)
VALUES ('rasoios-media', 'rasoios-media', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('rasoios-backups', 'rasoios-backups', FALSE)
ON CONFLICT (id) DO NOTHING;
