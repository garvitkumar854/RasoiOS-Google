-- RasoiOS 2.1: plan features, a dish limit, the call-waiter button and QR card designs.
-- Run after 0001 to 0004. It only adds and replaces, so version 2.0 keeps working until you deploy the new code.

begin;

-- ------------------------------------------------------------------- plans
-- What a plan includes is a list of feature codes. shared/plans.ts gives each one a name.

alter table public.plans
  add column features       text[] not null default '{}',
  add column max_menu_items int check (max_menu_items > 0),   -- null = unlimited
  add column badge          text not null default '' check (length(badge) <= 30);

-- Every plan keeps what it had. Paid plans also get the two new features.
update public.plans set features =
  array['qr_ordering','offers','customers','reports']
  || case when has_kds then array['kitchen'] else '{}'::text[] end
  || case when has_backups then array['backups'] else '{}'::text[] end
  || case when is_free then '{}'::text[] else array['waiter_call','branding'] end;

-- The four original plans get the new line-up, but only where nobody has edited them yet.
update public.plans set name = 'Free', tagline = 'For a small café trying QR menus', features = array['qr_ordering'],
  max_tables = 6, max_staff = 3, max_menu_items = 60
  where code = 'FREE_BASIC' and name = 'Community Free' and monthly_price = 0;
update public.plans set name = 'Starter', tagline = 'For one restaurant getting organised',
  features = array['qr_ordering','kitchen','offers','customers','reports','backups'], max_tables = 25, max_staff = 12, max_menu_items = 300
  where code = 'STARTER' and name = 'Starter Dining' and monthly_price = 1499;
update public.plans set name = 'Growth', tagline = 'For busy restaurants that want the full guest experience', badge = 'Most popular',
  features = array['qr_ordering','waiter_call','kitchen','offers','customers','reports','branding','backups'], max_tables = 80, max_staff = 40, max_menu_items = null
  where code = 'GROWTH' and name = 'Growth Hospitality' and monthly_price = 2999;
update public.plans set name = 'Premium', tagline = 'For large venues with many tables and staff',
  features = array['qr_ordering','waiter_call','kitchen','offers','customers','reports','branding','backups'], max_tables = null, max_staff = null, max_menu_items = null
  where code = 'ENTERPRISE' and name = 'Flagship Pro' and monthly_price = 5499;

alter table public.plans drop column has_kds, drop column has_backups;
alter table public.plans add constraint plans_known_features
  check (features <@ array['qr_ordering','waiter_call','kitchen','offers','customers','reports','branding','backups']);

create function private.has_feature(p_rid uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p_feature = any (p.features) from subscriptions s join plans p on p.id = s.plan_id where s.restaurant_id = p_rid), false);
$$;

-- Blocks adding or editing something the plan does not include. Switching it off is always allowed.
create function private.require_feature() returns trigger
language plpgsql security definer set search_path = public, private, pg_temp as $$
begin
  if current_setting('app.bulk_load', true) = 'on' then return new; end if;
  if tg_op = 'UPDATE' and not new.is_active then return new; end if;
  if not private.has_feature(new.restaurant_id, tg_argv[0]) then
    raise exception 'Your plan does not include %. Upgrade to use it.', tg_argv[1] using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger offers_need_plan before insert or update on public.offers
  for each row execute function private.require_feature('offers', 'offers');

-- Tables, staff and now dishes.
create or replace function private.enforce_limits() returns trigger
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare lim int; used int; plan_name text; what text;
begin
  if current_setting('app.bulk_load', true) = 'on' then return new; end if;
  -- Nested, because only memberships has is_active and PL/pgSQL checks every field it reads.
  if tg_table_name = 'memberships' then
    if (tg_op = 'UPDATE' and old.is_active) or not new.is_active then return new; end if;
  end if;
  -- One at a time per restaurant, so two people cannot both take the last slot.
  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 1));
  select case tg_table_name when 'dining_tables' then p.max_tables when 'memberships' then p.max_staff else p.max_menu_items end, p.name
    into lim, plan_name from subscriptions s join plans p on p.id = s.plan_id where s.restaurant_id = new.restaurant_id;
  if lim is null then return new; end if;
  if tg_table_name = 'dining_tables' then
    select count(*), 'tables' into used, what from dining_tables where restaurant_id = new.restaurant_id;
  elsif tg_table_name = 'memberships' then
    select count(*), 'staff accounts' into used, what from memberships where restaurant_id = new.restaurant_id and is_active;
  else
    select count(*), 'dishes' into used, what from menu_items where restaurant_id = new.restaurant_id;
  end if;
  if used >= lim then
    raise exception 'Your % plan includes up to % %. Upgrade to add more.', plan_name, lim, what using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger limit_menu_items before insert on public.menu_items for each row execute function private.enforce_limits();

-- ---------------------------------------------------------------- settings

alter table public.restaurant_settings
  add column waiter_call_enabled boolean not null default true,
  -- The QR card design chosen on the Tables page: {"template":"bold","headline":"...","wifi_name":"..."}.
  add column qr_design jsonb not null default '{}' check (jsonb_typeof(qr_design) = 'object' and length(qr_design::text) <= 2000);

-- ----------------------------------------------------------- service calls
-- A guest taps "Call waiter" on the QR menu. Staff see it at once; the guest sees when someone is coming.

create table public.service_calls (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id      uuid not null references public.dining_tables (id) on delete cascade,
  table_label   text not null,
  kind          text not null check (kind in ('WAITER','BILL','WATER','CUTLERY')),
  status        text not null default 'OPEN' check (status in ('OPEN','ACKNOWLEDGED','DONE')),
  repeats       int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  answered_at   timestamptz,
  answered_by   uuid references public.profiles (id) on delete set null,
  closed_at     timestamptz
);
create index service_calls_open_idx on public.service_calls (restaurant_id, created_at) where status <> 'DONE';
create index service_calls_table_idx on public.service_calls (table_id) where status <> 'DONE';
create index service_calls_day_idx on public.service_calls (restaurant_id, created_at);

alter table public.service_calls enable row level security;
revoke all on public.service_calls from anon, authenticated;
grant all on public.service_calls to service_role;
grant select on public.service_calls to authenticated;
create policy tenant_read on public.service_calls for select to authenticated using (restaurant_id in (select private.can_read('tables:read')));

create function private.broadcast_call() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform realtime.send(to_jsonb(new), 'call', 'restaurant:' || new.restaurant_id, true);
  exception when others then
    raise warning 'live update skipped: %', sqlerrm;  -- a call must never fail because of this
  end;
  return null;
end $$;

create trigger service_calls_live after insert or update on public.service_calls
  for each row execute function private.broadcast_call();

create function private.guest_calls(p_table_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'status', c.status, 'created_at', c.created_at) order by c.created_at), '[]')
  from service_calls c where c.table_id = p_table_id and c.status <> 'DONE' and c.created_at > now() - interval '3 hours';
$$;

create function public.call_waiter(p_slug text, p_token text, p_kind text) returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); s restaurant_settings; c service_calls;
begin
  if p_kind is null or p_kind not in ('WAITER','BILL','WATER','CUTLERY') then perform private.fail('Choose what you need.'); end if;
  select * into s from restaurant_settings where restaurant_id = t.restaurant_id;
  if not (s.waiter_call_enabled and private.has_feature(t.restaurant_id, 'waiter_call')
          and private.subscription_state(t.restaurant_id) in ('TRIALING','ACTIVE','GRACE')) then
    perform private.fail('Calling from the phone is not available here. Please wave to your waiter.');
  end if;
  select * into c from service_calls
  where table_id = t.id and kind = p_kind and status <> 'DONE' and created_at > now() - interval '3 hours' for update;
  if c.id is not null then
    -- Asking again after a minute reminds the staff. Quicker taps change nothing.
    if c.updated_at < now() - interval '1 minute' then
      update service_calls set status = 'OPEN', repeats = repeats + 1, updated_at = now() where id = c.id;
    end if;
  else
    if not private.allow('call:' || t.id, 6, 600) then perform private.fail('The staff have been told. Please wait a moment.'); end if;
    delete from service_calls where restaurant_id = t.restaurant_id and created_at < now() - interval '30 days';
    insert into service_calls (restaurant_id, table_id, table_label, kind) values (t.restaurant_id, t.id, t.number, p_kind);
  end if;
  return private.guest_calls(t.id);
end $$;

create function public.get_qr_calls(p_slug text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token);
begin
  return private.guest_calls(t.id);
end $$;

create function public.cancel_qr_call(p_slug text, p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token);
begin
  update service_calls set status = 'DONE', closed_at = now(), updated_at = now() where id = p_id and table_id = t.id and status <> 'DONE';
  return private.guest_calls(t.id);
end $$;

-- Staff: "On my way" (p_done = false) or "Done".
create function public.answer_call(p_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare c service_calls;
begin
  select * into c from service_calls where id = p_id for update;
  perform private.require(c.restaurant_id, 'tables:read');
  if c.status = 'DONE' then return; end if;
  update service_calls set
    status = case when p_done then 'DONE' else 'ACKNOWLEDGED' end,
    answered_at = coalesce(answered_at, now()), answered_by = coalesce(answered_by, auth.uid()),
    closed_at = case when p_done then now() end, updated_at = now()
  where id = p_id;
end $$;

-- ---------------------------------------------------------- replaced parts
-- Same as in 0003, with plan features added.

create or replace function public.get_me() returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  update restaurants set last_active_at = now()
  where last_active_at < now() - interval '6 hours' and status = 'ACTIVE'
    and id in (select restaurant_id from memberships where user_id = uid and is_active);

  select jsonb_build_object(
    'profile', to_jsonb(p),
    'is_admin', private.is_admin(),
    'trial_available', not exists (select 1 from trial_claims where email_hash = encode(sha256(convert_to(p.email, 'utf8')), 'hex')),
    'workspaces', coalesce((
      select jsonb_agg(jsonb_build_object(
        'restaurant_id', r.id, 'name', r.name, 'slug', r.slug, 'logo_path', r.logo_path, 'status', r.status,
        'timezone', r.timezone, 'role', m.role,
        'permissions', (select jsonb_agg(permission) from private.role_permissions rp where rp.role = m.role),
        'subscription', jsonb_build_object('state', private.subscription_state(r.id), 'ends_at', s.ends_at,
          'plan_id', pl.id, 'plan_name', pl.name, 'is_free', pl.is_free, 'features', to_jsonb(pl.features),
          'max_tables', pl.max_tables, 'max_staff', pl.max_staff, 'max_menu_items', pl.max_menu_items, 'requested_plan_id', s.requested_plan_id)
      ) order by r.created_at)
      from memberships m join restaurants r on r.id = m.restaurant_id and r.status <> 'DELETED'
      join subscriptions s on s.restaurant_id = r.id join plans pl on pl.id = s.plan_id
      where m.user_id = uid and m.is_active and p.status = 'ACTIVE'), '[]'))
  into result from profiles p where p.id = uid;
  return result;
end $$;

-- Without the branding feature, the QR menu uses the RasoiOS colour.
create or replace function public.get_public_menu(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('name', r.name, 'slug', r.slug, 'description', r.description, 'city', r.city, 'logo_path', r.logo_path,
      'brand_color', case when private.has_feature(r.id, 'branding') then s.brand_color end, 'menu_notice', s.menu_notice),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'name_hi', c.name_hi) order by c.sort_order, c.name) from menu_categories c where c.restaurant_id = r.id and c.is_active), '[]'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category_id', i.category_id, 'name', i.name, 'name_hi', i.name_hi, 'description', i.description,
        'image_path', i.image_path, 'price', i.price, 'food_type', i.food_type, 'spice_level', i.spice_level, 'tags', i.tags, 'is_bestseller', i.is_bestseller,
        'in_stock', i.in_stock, 'variants', i.variants, 'addons', i.addons) order by i.sort_order, i.name)
      from menu_items i join menu_categories c on c.id = i.category_id and c.is_active where i.restaurant_id = r.id and i.is_available), '[]'))
  from restaurants r join restaurant_settings s on s.restaurant_id = r.id where r.slug = p_slug and r.status = 'ACTIVE';
$$;

create or replace function public.get_qr_table(p_slug text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); s restaurant_settings; tz text; live boolean;
begin
  select * into s from restaurant_settings where restaurant_id = t.restaurant_id;
  select timezone into tz from restaurants where id = t.restaurant_id;
  live := private.subscription_state(t.restaurant_id) in ('TRIALING','ACTIVE','GRACE');
  return jsonb_build_object('table_number', t.number, 'table_name', t.name, 'require_guest_phone', s.require_guest_phone,
    'gst_enabled', s.gst_enabled, 'cgst_percent', s.cgst_percent, 'sgst_percent', s.sgst_percent, 'service_charge_percent', s.service_charge_percent,
    'accepting_orders', live and s.qr_ordering_enabled and private.has_feature(t.restaurant_id, 'qr_ordering') and private.is_open(s.opening_hours, tz),
    'can_call', live and s.waiter_call_enabled and private.has_feature(t.restaurant_id, 'waiter_call'),
    'branded', private.has_feature(t.restaurant_id, 'branding'),
    'calls', private.guest_calls(t.id));
end $$;

create or replace function public.place_qr_order(p_slug text, p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); s restaurant_settings; tz text; o orders;
begin
  if private.subscription_state(t.restaurant_id) not in ('TRIALING','ACTIVE','GRACE') or not private.has_feature(t.restaurant_id, 'qr_ordering') then
    perform private.fail('Online ordering is not available right now. Please ask your waiter.');
  end if;
  select * into s from restaurant_settings where restaurant_id = t.restaurant_id;
  select timezone into tz from restaurants where id = t.restaurant_id;
  if not s.qr_ordering_enabled then perform private.fail('QR ordering is paused right now. Please ask your waiter.'); end if;
  if not private.is_open(s.opening_hours, tz) then perform private.fail('The restaurant is closed right now.'); end if;
  if s.require_guest_phone and length(trim(coalesce(p->>'guest_phone',''))) < 6 then perform private.fail('Please enter your phone number.'); end if;
  if not private.allow('qr:' || t.id, 8, 300) then perform private.fail('Too many orders from this table. Please ask your waiter.'); end if;
  o := private.create_order(t.restaurant_id, t, 'QR', p);
  if o.table_id is distinct from t.id then perform private.fail('Please refresh the page and try again.'); end if;
  return private.guest_order(o);
end $$;

-- ------------------------------------------------------------- who may call

revoke all on all functions in schema private from public, anon;

do $$
declare f text;
begin
  foreach f in array array['call_waiter(text,text,text)','get_qr_calls(text,text)','cancel_qr_call(text,text,uuid)','answer_call(uuid,boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  grant execute on function public.answer_call(uuid, boolean) to authenticated;
  foreach f in array array['call_waiter(text,text,text)','get_qr_calls(text,text)','cancel_qr_call(text,text,uuid)'] loop
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;

commit;
