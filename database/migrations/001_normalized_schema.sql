-- RasoiOS normalized production schema (phase 1: additive, safe to apply before cutover).
-- This migration does not delete or alter rasoios_app_state. The API must be
-- migrated before the legacy state table is removed.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  normalized_email text not null unique,
  full_name text not null,
  mobile text not null default '',
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  business_email text not null,
  contact_number text not null,
  address text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  country text not null default 'India',
  gstin text not null default '',
  logo_object_key text,
  currency char(3) not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  status text not null default 'ACTIVE'
    check (status in ('ACTIVE','SUSPENDED','PENDING_DELETION','DELETED')),
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.restaurant_memberships (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('OWNER','RESTAURANT_ADMIN','MANAGER','CASHIER','WAITER','CHEF')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, user_id),
  unique (restaurant_id, id)
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  is_primary boolean not null default false,
  address text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, id),
  unique (restaurant_id, name)
);
create unique index if not exists branches_one_primary_per_restaurant
  on public.branches(restaurant_id) where is_primary;

create table if not exists public.restaurant_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  gst_enabled boolean not null default true,
  cgst_percent numeric(5,2) not null default 2.5 check (cgst_percent >= 0),
  sgst_percent numeric(5,2) not null default 2.5 check (sgst_percent >= 0),
  service_charge_percent numeric(5,2) not null default 0 check (service_charge_percent >= 0),
  upi_id text not null default '',
  upi_qr_object_key text,
  receipt_header text not null default '',
  receipt_footer text not null default '',
  brand_accent_hex char(7) not null default '#C2410C',
  require_guest_phone boolean not null default false,
  customer_menu_notice text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  tagline text not null default '',
  monthly_inr numeric(12,2) not null default 0 check (monthly_inr >= 0),
  yearly_inr numeric(12,2) not null default 0 check (yearly_inr >= 0),
  trial_days integer not null default 0 check (trial_days >= 0),
  is_free boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.plan_entitlements (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.subscription_plans(id) on delete cascade,
  feature_key text not null,
  label text not null,
  limit_value integer check (limit_value is null or limit_value >= 0),
  is_enabled boolean not null default true,
  unique (plan_id, feature_key)
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null unique references public.restaurants(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id),
  status text not null check (status in ('TRIALING','ACTIVE','EXPIRED','PAST_DUE','CANCELLED','SUSPENDED')),
  billing_cycle text not null check (billing_cycle in ('MONTHLY','YEARLY')),
  trial_ends_at timestamptz,
  renews_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, id)
);

create table if not exists public.subscription_history (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  event text not null,
  from_status text,
  to_status text not null,
  plan_name text not null,
  amount_inr numeric(12,2) not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (restaurant_id, subscription_id)
    references public.subscriptions(restaurant_id, id) on delete cascade
);

create table if not exists public.saas_payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id),
  plan_name text not null,
  billing_cycle text not null check (billing_cycle in ('MONTHLY','YEARLY')),
  amount_inr numeric(12,2) not null check (amount_inr >= 0),
  reference text not null,
  recorded_by_user_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  foreign key (restaurant_id, subscription_id)
    references public.subscriptions(restaurant_id, id)
);

create table if not exists public.trial_eligibility (
  normalized_email_hash text primary key,
  trial_used_at timestamptz not null,
  first_restaurant_id uuid not null references public.restaurants(id),
  retention_until timestamptz not null
);

create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  hindi_name text not null default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  unique (restaurant_id, id),
  unique (restaurant_id, name)
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid not null references public.menu_categories(id),
  name text not null,
  hindi_name text not null default '',
  description text not null default '',
  image_object_key text,
  price_inr numeric(12,2) not null check (price_inr >= 0),
  is_veg boolean not null default true,
  spice_level text not null default 'MILD' check (spice_level in ('MILD','MEDIUM','HOT','EXTRA_HOT')),
  is_bestseller boolean not null default false,
  is_available boolean not null default true,
  out_of_stock boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, id),
  foreign key (restaurant_id, category_id)
    references public.menu_categories(restaurant_id, id) on delete cascade
);

create table if not exists public.menu_item_variants (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  name text not null,
  price_delta_inr numeric(12,2) not null default 0,
  display_order integer not null default 0,
  unique (menu_item_id, name),
  foreign key (restaurant_id, menu_item_id)
    references public.menu_items(restaurant_id, id) on delete cascade
);

create table if not exists public.menu_item_addons (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  name text not null,
  price_inr numeric(12,2) not null default 0 check (price_inr >= 0),
  display_order integer not null default 0,
  unique (menu_item_id, name),
  foreign key (restaurant_id, menu_item_id)
    references public.menu_items(restaurant_id, id) on delete cascade
);

create table if not exists public.dining_areas (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  unique (restaurant_id, id),
  unique (restaurant_id, name)
);

create table if not exists public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  dining_area_id uuid not null references public.dining_areas(id),
  table_number text not null,
  name text not null default '',
  capacity integer not null default 2 check (capacity > 0),
  unique (restaurant_id, id),
  unique (restaurant_id, table_number),
  foreign key (restaurant_id, dining_area_id)
    references public.dining_areas(restaurant_id, id) on delete cascade
);

create table if not exists public.table_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.restaurant_tables(id) on delete cascade,
  token_hash text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (restaurant_id, table_id)
    references public.restaurant_tables(restaurant_id, id) on delete cascade
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  phone text not null default '',
  visit_count integer not null default 0 check (visit_count >= 0),
  created_at timestamptz not null default now(),
  unique (restaurant_id, id)
);

create table if not exists public.discount_offers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  code text not null,
  title text not null,
  discount_type text not null check (discount_type in ('FIXED','PERCENTAGE')),
  discount_value numeric(12,2) not null check (discount_value >= 0),
  min_order_inr numeric(12,2) not null default 0 check (min_order_inr >= 0),
  applicable_category_id uuid references public.menu_categories(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  check (ends_at > starts_at),
  unique (restaurant_id, code)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  table_id uuid not null references public.restaurant_tables(id),
  order_number text not null,
  idempotency_key text not null,
  source text not null check (source in ('QR','WAITER')),
  status text not null check (status in ('PENDING','ACCEPTED','PREPARING','READY','SERVED','CANCELLED')),
  guest_name text not null default '',
  guest_phone text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, id),
  unique (restaurant_id, order_number),
  unique (restaurant_id, idempotency_key),
  foreign key (restaurant_id, branch_id) references public.branches(restaurant_id, id),
  foreign key (restaurant_id, table_id) references public.restaurant_tables(restaurant_id, id)
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price_inr numeric(12,2) not null check (unit_price_inr >= 0),
  variant_name text,
  addons jsonb not null default '[]'::jsonb check (jsonb_typeof(addons) = 'array'),
  line_total_inr numeric(12,2) not null check (line_total_inr >= 0),
  notes text not null default '',
  foreign key (restaurant_id, order_id)
    references public.orders(restaurant_id, id) on delete cascade
);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null check (status in ('PENDING','ACCEPTED','PREPARING','READY','SERVED','CANCELLED')),
  changed_by_user_id uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  foreign key (restaurant_id, order_id)
    references public.orders(restaurant_id, id) on delete cascade
);

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null unique references public.orders(id),
  bill_number text not null,
  offer_code text,
  subtotal_inr numeric(12,2) not null check (subtotal_inr >= 0),
  discount_inr numeric(12,2) not null default 0 check (discount_inr >= 0),
  taxable_amount_inr numeric(12,2) not null check (taxable_amount_inr >= 0),
  service_charge_inr numeric(12,2) not null default 0 check (service_charge_inr >= 0),
  cgst_percent numeric(5,2) not null default 0,
  sgst_percent numeric(5,2) not null default 0,
  cgst_inr numeric(12,2) not null default 0,
  sgst_inr numeric(12,2) not null default 0,
  total_payable_inr numeric(12,2) not null check (total_payable_inr >= 0),
  paid_amount_inr numeric(12,2) not null default 0 check (paid_amount_inr >= 0),
  payment_status text not null check (payment_status in ('PENDING','PARTIALLY_PAID','PAID','FAILED','REFUNDED')),
  customer_marked_upi_paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (restaurant_id, bill_number),
  unique (restaurant_id, id),
  foreign key (restaurant_id, order_id)
    references public.orders(restaurant_id, id)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  bill_id uuid not null references public.bills(id) on delete cascade,
  method text not null check (method in ('CASH','UPI','CARD','SPLIT')),
  amount_inr numeric(12,2) not null check (amount_inr >= 0),
  reference_id text not null default '',
  status text not null check (status in ('PENDING','PARTIALLY_PAID','PAID','FAILED','REFUNDED')),
  verified_by_user_id uuid references public.profiles(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (restaurant_id, bill_id)
    references public.bills(restaurant_id, id) on delete cascade
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id) on delete set null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_scope text not null check (actor_scope in ('TENANT','SUPER_ADMIN','SYSTEM')),
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id) on delete set null,
  name text not null,
  email text not null,
  subject text not null,
  message text not null,
  status text not null default 'OPEN' check (status in ('OPEN','IN_PROGRESS','RESOLVED')),
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  title text not null,
  message text not null,
  category text not null check (category in ('BILLING','INACTIVITY','SYSTEM','SUPPORT')),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  platform_name text not null default 'RasoiOS',
  default_trial_days integer not null default 14 check (default_trial_days >= 0),
  inactivity_reminder_days integer not null default 14 check (inactivity_reminder_days >= 0),
  allow_free_plan boolean not null default true,
  support_email text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.backup_jobs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  storage_object_key text not null unique,
  archive_version text not null,
  checksum_sha256 text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  record_count integer not null check (record_count >= 0),
  kind text not null check (kind in ('MANUAL','PRE_RESTORE_SNAPSHOT','SCHEDULED')),
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Tenant access helper functions. The API currently uses a server-only key, so
-- requests must still pass the application's RBAC checks. These policies also
-- protect rows if authenticated Supabase clients are introduced later.
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_platform_admin) $$;

create or replace function public.has_restaurant_access(target_restaurant_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.is_platform_admin() or exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id = target_restaurant_id and m.user_id = auth.uid() and m.is_active
  )
$$;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'restaurant_memberships','branches','restaurant_settings','subscriptions',
    'subscription_history','saas_payments','menu_categories',
    'menu_items','menu_item_variants','menu_item_addons','dining_areas',
    'restaurant_tables','table_qr_tokens','customers','discount_offers','orders',
    'order_items','order_status_history','bills','payments','audit_logs',
    'notifications','backup_jobs'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format(
      'create policy tenant_scope on public.%I for all to authenticated using (public.has_restaurant_access(restaurant_id)) with check (public.has_restaurant_access(restaurant_id))',
      table_name
    );
  end loop;
end $$;

-- These records are visible only to the server-side API/service key.
alter table public.trial_eligibility enable row level security;

alter table public.profiles enable row level security;
create policy profile_self_or_admin_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_platform_admin());
create policy profile_admin_write on public.profiles for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.restaurants enable row level security;
create policy restaurant_member_read on public.restaurants for select to authenticated
  using (public.has_restaurant_access(id));
create policy restaurant_admin_write on public.restaurants for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.subscription_plans enable row level security;
create policy active_plans_read on public.subscription_plans for select to anon, authenticated
  using (is_active or public.is_platform_admin());
create policy platform_admin_plans_write on public.subscription_plans for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.plan_entitlements enable row level security;
create policy active_entitlements_read on public.plan_entitlements for select to anon, authenticated
  using (exists (select 1 from public.subscription_plans p where p.id = plan_id and (p.is_active or public.is_platform_admin())));
create policy platform_admin_entitlements_write on public.plan_entitlements for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.support_requests enable row level security;
create policy support_admin_only on public.support_requests for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.platform_settings enable row level security;
create policy platform_settings_admin_only on public.platform_settings for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create index if not exists memberships_user_active_idx on public.restaurant_memberships(user_id, is_active);
create index if not exists orders_restaurant_created_idx on public.orders(restaurant_id, created_at desc);
create index if not exists orders_restaurant_status_idx on public.orders(restaurant_id, status, created_at desc);
create index if not exists bills_restaurant_created_idx on public.bills(restaurant_id, created_at desc);
create index if not exists payments_restaurant_created_idx on public.payments(restaurant_id, created_at desc);
create index if not exists audit_logs_restaurant_created_idx on public.audit_logs(restaurant_id, created_at desc);
create index if not exists notifications_restaurant_created_idx on public.notifications(restaurant_id, created_at desc);
create index if not exists backups_restaurant_created_idx on public.backup_jobs(restaurant_id, created_at desc);
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('rasoios-backups', 'rasoios-backups', false)
on conflict (id) do update set public = false;
