-- RasoiOS v2 - 1/4: tables
-- Run the four files in order (Supabase Dashboard -> SQL Editor), once each.
-- Version 1 data (rasoios_app_state) is never touched.

begin;

create schema if not exists private;

-- Very old builds left unused tables with the same names. Move them aside, never delete.
do $$
declare t text;
begin
  if to_regclass('public.profiles') is not null and to_regclass('private.counters') is not null then
    raise exception 'RasoiOS v2 tables already exist. This file only needs to run once.';
  end if;
  foreach t in array array['payments','bills','orders','menu_items','menu_categories','restaurants',
                           'trial_eligibility','users','subscription_plans'] loop
    if to_regclass('public.' || t) is not null then
      create schema if not exists legacy_unused;
      execute format('alter table public.%I set schema legacy_unused', t);
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------------ people

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  email                text not null unique check (email = lower(email)),
  full_name            text not null check (length(full_name) between 2 and 100),
  phone                text not null default '' check (length(phone) <= 20),
  avatar_path          text,
  status               text not null default 'PENDING' check (status in ('PENDING','ACTIVE','DISABLED')),
  must_change_password boolean not null default false,
  created_at           timestamptz not null default now()
);
create index profiles_pending_idx on public.profiles (created_at) where status = 'PENDING';

create table public.platform_admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Version 1 password hashes, deleted one by one as people sign in. Server only.
create table public.legacy_credentials (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  password_hash text not null
);

-- ------------------------------------------------------------------- plans

create table public.plans (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  tagline       text not null default '',
  monthly_price numeric(10,2) not null default 0 check (monthly_price >= 0),
  yearly_price  numeric(10,2) not null default 0 check (yearly_price >= 0),
  trial_days    int not null default 14 check (trial_days between 0 and 90),
  max_tables    int check (max_tables > 0),   -- null = unlimited
  max_staff     int check (max_staff > 0),    -- null = unlimited
  has_kds       boolean not null default true,
  has_backups   boolean not null default true,
  is_free       boolean not null default false,
  is_active     boolean not null default true,
  sort_order    int not null default 0
);

insert into public.plans (code, name, tagline, monthly_price, yearly_price, trial_days, max_tables, max_staff, has_kds, is_free, sort_order) values
  ('FREE_BASIC', 'Community Free',      'For micro cafes trying digital menus',        0,     0,  0,   6,   3, false, true,  0),
  ('STARTER',    'Starter Dining',      'For growing single-outlet restaurants',    1499, 14990, 14,  25,  12, true,  false, 1),
  ('GROWTH',     'Growth Hospitality',  'For busy dining rooms with several areas', 2999, 29990, 14,  80,  40, true,  false, 2),
  ('ENTERPRISE', 'Flagship Pro',        'For large, high-cover venues',             5499, 54990, 14, 500, 250, true,  false, 3);

-- ------------------------------------------------------------- restaurants

create table public.restaurants (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  name           text not null check (length(name) between 2 and 120),
  description    text not null default '' check (length(description) <= 400),
  email          text not null default '',
  phone          text not null default '',
  address        text not null default '',
  city           text not null default '',
  state          text not null default '',
  postal_code    text not null default '',
  country        text not null default 'India',
  gstin          text not null default '' check (length(gstin) <= 20),
  logo_path      text,
  timezone       text not null default 'Asia/Kolkata',
  status         text not null default 'ACTIVE' check (status in ('ACTIVE','SUSPENDED','DELETED')),
  last_active_at timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

create table public.restaurant_settings (
  restaurant_id          uuid primary key references public.restaurants (id) on delete cascade,
  gst_enabled            boolean not null default false,
  cgst_percent           numeric(5,2) not null default 2.5 check (cgst_percent between 0 and 50),
  sgst_percent           numeric(5,2) not null default 2.5 check (sgst_percent between 0 and 50),
  service_charge_percent numeric(5,2) not null default 0 check (service_charge_percent between 0 and 50),
  upi_id                 text not null default '' check (length(upi_id) <= 120),
  upi_qr_path            text,
  receipt_header         text not null default '' check (length(receipt_header) <= 200),
  receipt_footer         text not null default 'Thank you for dining with us!' check (length(receipt_footer) <= 200),
  receipt_width          int not null default 80 check (receipt_width in (58, 80)),
  brand_color            text not null default '#C2410C' check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  require_guest_phone    boolean not null default false,
  menu_notice            text not null default '' check (length(menu_notice) <= 250),
  qr_ordering_enabled    boolean not null default true,
  -- {} = always open. Otherwise {"1":["11:00","23:00"], ...}, 1 = Monday; a missing day is closed.
  opening_hours          jsonb not null default '{}' check (jsonb_typeof(opening_hours) = 'object')
);

-- Order and invoice counters. The row lock is what keeps numbers unique and gap-free.
create table private.counters (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  next_order    int not null default 1001,
  next_bill     int not null default 1
);

create table public.memberships (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          text not null check (role in ('OWNER','RESTAURANT_ADMIN','MANAGER','CASHIER','WAITER','CHEF')),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (restaurant_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

-- ----------------------------------------------------------- subscriptions

create table public.subscriptions (
  restaurant_id    uuid primary key references public.restaurants (id) on delete cascade,
  plan_id          uuid not null references public.plans (id),
  status           text not null check (status in ('TRIALING','ACTIVE','EXPIRED','CANCELLED')),
  billing_cycle    text not null default 'MONTHLY' check (billing_cycle in ('MONTHLY','YEARLY')),
  ends_at          timestamptz,               -- trial or paid period end; null = no end (free plan)
  requested_plan_id uuid references public.plans (id),
  requested_cycle  text check (requested_cycle in ('MONTHLY','YEARLY')),
  requested_at     timestamptz,
  updated_at       timestamptz not null default now()
);

create table public.subscription_events (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  event         text not null,
  plan_name     text not null default '',
  amount        numeric(10,2) not null default 0,
  note          text not null default '',
  created_at    timestamptz not null default now()
);
create index subscription_events_idx on public.subscription_events (restaurant_id, created_at desc);

create table public.saas_payments (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id),
  plan_name     text not null,
  billing_cycle text not null,
  amount        numeric(10,2) not null check (amount >= 0),
  reference     text not null default '',
  recorded_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index saas_payments_idx on public.saas_payments (created_at desc);

-- One free trial per email, remembered even if the restaurant is deleted.
create table public.trial_claims (
  email_hash    text primary key,
  restaurant_id uuid,
  claimed_at    timestamptz not null default now()
);

-- ------------------------------------------------------------ menu, tables

create table public.menu_categories (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name          text not null check (length(name) between 1 and 80),
  name_hi       text not null default '' check (length(name_hi) <= 80),
  sort_order    int not null default 0,
  is_active     boolean not null default true,
  unique (id, restaurant_id)
);
create index menu_categories_idx on public.menu_categories (restaurant_id, sort_order);

create table public.menu_items (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  category_id   uuid not null,
  name          text not null check (length(name) between 1 and 120),
  name_hi       text not null default '' check (length(name_hi) <= 120),
  description   text not null default '' check (length(description) <= 400),
  image_path    text,
  price         numeric(10,2) not null check (price >= 0),
  food_type     text not null default 'VEG' check (food_type in ('VEG','EGG','NON_VEG')),
  spice_level   text not null default 'MEDIUM' check (spice_level in ('MILD','MEDIUM','HOT','EXTRA_HOT')),
  tags          text[] not null default '{}' check (cardinality(tags) <= 8),
  is_bestseller boolean not null default false,
  is_available  boolean not null default true,   -- false = hidden from menus
  in_stock      boolean not null default true,   -- false = shown as sold out
  sort_order    int not null default 0,
  variants      jsonb not null default '[]' check (jsonb_typeof(variants) = 'array'),  -- [{id,name,price_delta}]
  addons        jsonb not null default '[]' check (jsonb_typeof(addons) = 'array'),    -- [{id,name,price}]
  -- The pair guarantees an item can never point at another restaurant's category.
  foreign key (category_id, restaurant_id) references public.menu_categories (id, restaurant_id)
);
create index menu_items_idx on public.menu_items (restaurant_id, category_id, sort_order);

create table public.dining_areas (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name          text not null check (length(name) between 1 and 80),
  sort_order    int not null default 0,
  unique (id, restaurant_id)
);
create index dining_areas_idx on public.dining_areas (restaurant_id);

create table public.dining_tables (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  area_id       uuid not null,
  number        text not null check (length(number) between 1 and 20),
  name          text not null default '' check (length(name) <= 60),
  capacity      int not null default 4 check (capacity between 1 and 50),
  qr_token      text not null unique default replace(gen_random_uuid()::text, '-', ''),
  qr_enabled    boolean not null default true,
  unique (restaurant_id, number),
  foreign key (area_id, restaurant_id) references public.dining_areas (id, restaurant_id)
);

create table public.offers (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants (id) on delete cascade,
  code           text not null check (code = upper(code) and length(code) between 2 and 30),
  title          text not null check (length(title) between 2 and 100),
  discount_type  text not null check (discount_type in ('FIXED','PERCENTAGE')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  min_order      numeric(10,2) not null default 0 check (min_order >= 0),
  category_id    uuid references public.menu_categories (id) on delete cascade,
  starts_at      timestamptz not null default now(),
  ends_at        timestamptz not null,
  is_active      boolean not null default true,
  unique (restaurant_id, code),
  check (discount_type = 'FIXED' or discount_value <= 100),
  check (ends_at > starts_at)
);

-- --------------------------------------------------------- orders, billing

create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  phone         text not null check (length(phone) between 6 and 20),
  name          text not null default 'Guest',
  visit_count   int not null default 1,
  last_visit_at timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  unique (restaurant_id, phone)
);
create index customers_recent_idx on public.customers (restaurant_id, last_visit_at desc);

create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references public.restaurants (id) on delete cascade,
  table_id        uuid references public.dining_tables (id) on delete set null,
  table_label     text not null,
  order_number    text not null,
  idempotency_key text not null,
  source          text not null check (source in ('QR','WAITER')),
  status          text not null default 'PENDING'
                  check (status in ('PENDING','ACCEPTED','PREPARING','READY','SERVED','CANCELLED')),
  guest_name      text not null default '',
  guest_phone     text not null default '',
  notes           text not null default '',
  items           jsonb not null,               -- price snapshot of every line
  subtotal        numeric(12,2) not null,
  history         jsonb not null default '[]',  -- [{status,at,by}]
  cancel_reason   text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  closed_at       timestamptz,                  -- set when paid and served, or cancelled
  unique (restaurant_id, order_number),
  unique (restaurant_id, idempotency_key)
);
create index orders_recent_idx on public.orders (restaurant_id, created_at desc);
create index orders_open_idx on public.orders (restaurant_id) where closed_at is null;
create index orders_table_idx on public.orders (table_id) where table_id is not null;

create table public.bills (
  id                uuid primary key default gen_random_uuid(),
  restaurant_id     uuid not null references public.restaurants (id) on delete cascade,
  order_id          uuid unique references public.orders (id) on delete set null,  -- null once archived
  order_number      text not null,
  table_label       text not null,
  bill_number       text not null,
  offer_code        text,
  subtotal          numeric(12,2) not null,
  discount          numeric(12,2) not null default 0,
  taxable           numeric(12,2) not null,
  service_charge    numeric(12,2) not null default 0,
  cgst_percent      numeric(5,2) not null default 0,
  sgst_percent      numeric(5,2) not null default 0,
  cgst              numeric(12,2) not null default 0,
  sgst              numeric(12,2) not null default 0,
  total             numeric(12,2) not null,
  paid              numeric(12,2) not null default 0,
  status            text not null default 'PENDING' check (status in ('PENDING','PARTIAL','PAID','VOID')),
  upi_claimed_at    timestamptz,                -- guest pressed "I have paid"; staff still verify
  created_at        timestamptz not null default now(),
  paid_at           timestamptz,
  unique (restaurant_id, bill_number)
);
create index bills_recent_idx on public.bills (restaurant_id, created_at desc);
create index bills_paid_idx on public.bills (restaurant_id, paid_at) where status = 'PAID';
create index bills_unpaid_idx on public.bills (restaurant_id) where status in ('PENDING','PARTIAL');

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  bill_id       uuid not null references public.bills (id) on delete cascade,
  method        text not null check (method in ('CASH','UPI','CARD')),
  amount        numeric(12,2) not null check (amount > 0),
  reference     text not null default '',
  note          text not null default '',
  verified_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index payments_recent_idx on public.payments (restaurant_id, created_at desc);
create index payments_bill_idx on public.payments (bill_id);

-- One small row per restaurant per day. Reports stay fast after old orders are archived.
create table public.daily_sales (
  restaurant_id  uuid not null references public.restaurants (id) on delete cascade,
  day            date not null,
  orders         int not null default 0,
  cancelled      int not null default 0,
  bills          int not null default 0,
  revenue        numeric(12,2) not null default 0,
  taxable        numeric(12,2) not null default 0,
  discount       numeric(12,2) not null default 0,
  service_charge numeric(12,2) not null default 0,
  cgst           numeric(12,2) not null default 0,
  sgst           numeric(12,2) not null default 0,
  cash           numeric(12,2) not null default 0,
  upi            numeric(12,2) not null default 0,
  card           numeric(12,2) not null default 0,
  hours          jsonb not null default '{}',   -- {"13": orders}
  items          jsonb not null default '{}',   -- {"Dal": [quantity, revenue]}
  primary key (restaurant_id, day)
);

-- --------------------------------------------------------------- platform

create table public.backups (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind          text not null check (kind in ('MANUAL','AUTO','PRE_RESTORE','ARCHIVE')),
  path          text not null,
  size_bytes    bigint not null default 0,
  checksum      text not null default '',
  record_count  int not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index backups_idx on public.backups (restaurant_id, created_at desc);

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  title         text not null check (length(title) between 1 and 150),
  message       text not null default '' check (length(message) <= 1000),
  category      text not null default 'SYSTEM' check (category in ('BILLING','INACTIVITY','SYSTEM','SUPPORT')),
  is_read       boolean not null default false,
  created_at    timestamptz not null default now()
);
create index notifications_idx on public.notifications (restaurant_id, created_at desc);

create table public.support_requests (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text not null,
  subject    text not null,
  message    text not null,
  status     text not null default 'OPEN' check (status in ('OPEN','IN_PROGRESS','RESOLVED')),
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id            bigint generated always as identity primary key,
  restaurant_id uuid,
  actor_id      uuid,
  action        text not null,
  detail        jsonb not null default '{}',
  created_at    timestamptz not null default now()
);
create index audit_logs_idx on public.audit_logs (created_at desc);

create table public.platform_settings (
  id                   boolean primary key default true check (id),
  support_email        text not null default '',
  support_phone        text not null default '',
  payment_instructions text not null default '',   -- shown to owners when they request a paid plan
  grace_days           int not null default 3 check (grace_days between 0 and 30),
  inactivity_days      int not null default 21 check (inactivity_days between 1 and 365),
  archive_after_days   int not null default 90 check (archive_after_days between 30 and 3650)
);
insert into public.platform_settings default values;

create table private.job_state (
  id         boolean primary key default true check (id),
  rolled_to  date not null default '2000-01-01',   -- daily_sales is final up to this day
  last_run   timestamptz
);
insert into private.job_state default values;

create table private.rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  hits         int not null default 1
);

commit;
