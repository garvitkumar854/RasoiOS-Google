-- RasoiOS PostgreSQL Row Level Security (RLS) Migration
-- Ensures strict tenant isolation at the database engine layer.
-- NestJS must connect via the non-superuser role `rasoi_app_user` and set
-- transaction-local context via `SET LOCAL` inside every Prisma $transaction.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rasoi_app_user') THEN
    CREATE ROLE rasoi_app_user NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- Helper function returning current transaction restaurant UUID safely
CREATE OR REPLACE FUNCTION app_current_restaurant_id() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_restaurant_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS boolean AS $$
  SELECT COALESCE(NULLIF(current_setting('app.is_super_admin', true), '')::boolean, false);
$$ LANGUAGE sql STABLE;

-- Enable and FORCE RLS on every tenant-owned table
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches FORCE ROW LEVEL SECURITY;

ALTER TABLE restaurant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE restaurant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_categories FORCE ROW LEVEL SECURITY;

ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items FORCE ROW LEVEL SECURITY;

ALTER TABLE dining_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE dining_areas FORCE ROW LEVEL SECURITY;

ALTER TABLE tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE tables FORCE ROW LEVEL SECURITY;

ALTER TABLE table_qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_qr_tokens FORCE ROW LEVEL SECURITY;

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;

ALTER TABLE discounts_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE discounts_offers FORCE ROW LEVEL SECURITY;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;

ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills FORCE ROW LEVEL SECURITY;

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;

ALTER TABLE backup_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_jobs FORCE ROW LEVEL SECURITY;

-- Strict tenant isolation policies (Super Admin cannot bypass operational table RLS)
CREATE POLICY tenant_isolation_branches ON branches
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_memberships ON restaurant_memberships
  USING (restaurant_id = app_current_restaurant_id() OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_settings ON restaurant_settings
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_categories ON menu_categories
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_items ON menu_items
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_areas ON dining_areas
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_tables ON tables
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_qr_tokens ON table_qr_tokens
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_customers ON customers
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_offers ON discounts_offers
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_orders ON orders
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_order_items ON order_items
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_bills ON bills
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_payments ON payments
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());

CREATE POLICY tenant_isolation_backups ON backup_jobs
  USING (restaurant_id = app_current_restaurant_id())
  WITH CHECK (restaurant_id = app_current_restaurant_id());
