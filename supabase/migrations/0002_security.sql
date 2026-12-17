-- RasoiOS v2 - 2/4: who can see and change what
-- Every table has Row Level Security. The browser can only do what is granted here.

begin;

-- ------------------------------------------------------------- permissions
-- Must match shared/rbac.ts (a test compares them).

create table private.role_permissions (role text, permission text, primary key (role, permission));

insert into private.role_permissions (role, permission)
select r.role, p from (values
  ('OWNER', array['dashboard:read','settings:write','menu:read','menu:write','tables:read','tables:write','orders:read','orders:create','orders:edit_draft','kitchen:update','billing:read','billing:write','payments:verify','offers:read','offers:write','staff:read','staff:manage','reports:read','backups:manage','subscription:manage']),
  ('RESTAURANT_ADMIN', array['dashboard:read','settings:write','menu:read','menu:write','tables:read','tables:write','orders:read','orders:create','orders:edit_draft','kitchen:update','billing:read','billing:write','payments:verify','offers:read','offers:write','staff:read','staff:manage','reports:read','backups:manage']),
  ('MANAGER', array['dashboard:read','menu:read','menu:write','tables:read','tables:write','orders:read','orders:create','orders:edit_draft','kitchen:update','billing:read','billing:write','payments:verify','offers:read','offers:write','staff:read','reports:read']),
  ('CASHIER', array['dashboard:read','menu:read','tables:read','orders:read','billing:read','billing:write','payments:verify','offers:read','reports:read']),
  ('WAITER', array['menu:read','tables:read','orders:read','orders:create','orders:edit_draft']),
  ('CHEF', array['menu:read','orders:read','kitchen:update'])
) as r(role, perms), unnest(r.perms) as p;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from platform_admins a join profiles p on p.id = a.user_id
    where a.user_id = (select auth.uid()) and p.status = 'ACTIVE');
$$;

-- TRIALING / ACTIVE / GRACE can write. EXPIRED / CANCELLED are read-only.
-- Worked out from the date each time, so it is right even if the daily job did not run.
create function private.subscription_state(p_rid uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when s.status in ('EXPIRED','CANCELLED') then s.status
    when s.ends_at is null or now() < s.ends_at then s.status
    when now() < s.ends_at + make_interval(days => (select grace_days from platform_settings)) then 'GRACE'
    else 'EXPIRED' end
  from subscriptions s where s.restaurant_id = p_rid;
$$;

-- Restaurants where the signed-in user holds a permission.
create function private.can_read(p_permission text) returns setof uuid
language sql stable security definer set search_path = public, private, pg_temp as $$
  select m.restaurant_id
  from memberships m
  join profiles p on p.id = m.user_id and p.status = 'ACTIVE'
  join restaurants r on r.id = m.restaurant_id and r.status = 'ACTIVE'
  join private.role_permissions rp on rp.role = m.role and rp.permission = p_permission
  where m.user_id = (select auth.uid()) and m.is_active;
$$;

-- The same, but only while the subscription allows changes.
create function private.can_write(p_permission text) returns setof uuid
language sql stable security definer set search_path = public, private, pg_temp as $$
  select rid from private.can_read(p_permission) as rid
  where private.subscription_state(rid) in ('TRIALING','ACTIVE','GRACE');
$$;

grant usage on schema private to authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on function private.is_admin(), private.can_read(text), private.can_write(text) to authenticated;

-- ------------------------------------------------------------------ grants
-- Start from nothing, then allow only what the app uses (per column where it matters).

do $$
declare t text;
begin
  foreach t in array array['profiles','platform_admins','legacy_credentials','plans','restaurants','restaurant_settings',
    'memberships','subscriptions','subscription_events','saas_payments','trial_claims','menu_categories','menu_items',
    'dining_areas','dining_tables','offers','customers','orders','bills','payments','daily_sales','backups',
    'notifications','support_requests','audit_logs','platform_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select on public.plans to anon, authenticated;
grant insert, update on public.plans to authenticated;
grant select on public.platform_settings to authenticated;
grant update on public.platform_settings to authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_path) on public.profiles to authenticated;

grant select on public.restaurants, public.restaurant_settings, public.memberships, public.subscriptions,
  public.subscription_events, public.saas_payments, public.menu_categories, public.menu_items,
  public.dining_areas, public.dining_tables, public.offers, public.customers, public.orders, public.bills,
  public.payments, public.daily_sales, public.backups, public.notifications, public.support_requests,
  public.audit_logs to authenticated;

grant update (name, description, email, phone, address, city, state, postal_code, gstin, logo_path, timezone)
  on public.restaurants to authenticated;
grant update on public.restaurant_settings to authenticated;
grant update (role, is_active) on public.memberships to authenticated;
grant insert, update, delete on public.menu_categories, public.menu_items, public.dining_areas, public.offers to authenticated;
grant insert (restaurant_id, area_id, number, name, capacity), update (area_id, number, name, capacity, qr_enabled), delete
  on public.dining_tables to authenticated;
grant update (is_read) on public.notifications to authenticated;
grant update (status) on public.support_requests to authenticated;

-- ---------------------------------------------------------------- policies

create policy visitors_read_plans on public.plans for select to anon using (is_active);
create policy read_plans on public.plans for select to authenticated using (is_active or (select private.is_admin()));
create policy admin_add_plans on public.plans for insert to authenticated with check ((select private.is_admin()));
create policy admin_edit_plans on public.plans for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy read_platform_settings on public.platform_settings for select to authenticated using (true);
create policy admin_edit_platform_settings on public.platform_settings for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy read_own_profile on public.profiles for select to authenticated using (id = (select auth.uid()) or (select private.is_admin()));
create policy edit_own_profile on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy read_support on public.support_requests for select to authenticated using ((select private.is_admin()));
create policy edit_support on public.support_requests for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy read_audit on public.audit_logs for select to authenticated using ((select private.is_admin()));
create policy read_saas_payments on public.saas_payments for select to authenticated using ((select private.is_admin()));

create policy read_restaurant on public.restaurants for select to authenticated using (id in (select private.can_read('menu:read')));
create policy edit_restaurant on public.restaurants for update to authenticated
  using (id in (select private.can_write('settings:write'))) with check (id in (select private.can_write('settings:write')));

create policy read_own_membership on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or restaurant_id in (select private.can_read('staff:read')));
-- Owners can never be changed this way, and nobody can be promoted to owner.
create policy edit_staff on public.memberships for update to authenticated
  using (role <> 'OWNER' and restaurant_id in (select private.can_write('staff:manage')))
  with check (role <> 'OWNER' and restaurant_id in (select private.can_write('staff:manage')));

create policy read_notifications on public.notifications for select to authenticated using (restaurant_id in (select private.can_read('dashboard:read')));
create policy mark_notifications on public.notifications for update to authenticated
  using (restaurant_id in (select private.can_read('dashboard:read'))) with check (restaurant_id in (select private.can_read('dashboard:read')));

-- Read-only tables (changes go through functions).
do $$
declare x text[];
begin
  foreach x slice 1 in array array[
    ['restaurant_settings','menu:read'], ['subscriptions','dashboard:read'], ['subscription_events','dashboard:read'],
    ['menu_categories','menu:read'], ['menu_items','menu:read'], ['dining_areas','tables:read'], ['dining_tables','tables:read'],
    ['offers','offers:read'], ['customers','billing:read'], ['orders','orders:read'], ['bills','orders:read'],
    ['payments','billing:read'], ['daily_sales','reports:read'], ['backups','backups:manage']] loop
    execute format('create policy tenant_read on public.%I for select to authenticated using (restaurant_id in (select private.can_read(%L)))', x[1], x[2]);
  end loop;
end $$;

-- Tables that staff edit directly.
do $$
declare x text[];
begin
  foreach x slice 1 in array array[
    ['menu_categories','menu:write'], ['menu_items','menu:write'], ['dining_areas','tables:write'],
    ['dining_tables','tables:write'], ['offers','offers:write'], ['restaurant_settings','settings:write']] loop
    execute format('create policy tenant_update on public.%1$I for update to authenticated using (restaurant_id in (select private.can_write(%2$L))) with check (restaurant_id in (select private.can_write(%2$L)))', x[1], x[2]);
    if x[1] <> 'restaurant_settings' then
      execute format('create policy tenant_insert on public.%I for insert to authenticated with check (restaurant_id in (select private.can_write(%L)))', x[1], x[2]);
      execute format('create policy tenant_delete on public.%I for delete to authenticated using (restaurant_id in (select private.can_write(%L)))', x[1], x[2]);
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------- plan limits

create function private.enforce_limits() returns trigger
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare lim int; used int; plan_name text;
begin
  if current_setting('app.bulk_load', true) = 'on' then return new; end if;
  -- One at a time per restaurant, so two people cannot both take the last slot.
  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 1));
  if tg_table_name = 'dining_tables' then
    select p.max_tables, p.name into lim, plan_name from subscriptions s join plans p on p.id = s.plan_id where s.restaurant_id = new.restaurant_id;
    select count(*) into used from dining_tables where restaurant_id = new.restaurant_id;
    if used >= lim then
      raise exception 'Your % plan includes up to % tables. Upgrade to add more.', plan_name, lim using errcode = 'P0001';
    end if;
  else
    if tg_op = 'UPDATE' and old.is_active then return new; end if;
    if not new.is_active then return new; end if;
    select p.max_staff, p.name into lim, plan_name from subscriptions s join plans p on p.id = s.plan_id where s.restaurant_id = new.restaurant_id;
    select count(*) into used from memberships where restaurant_id = new.restaurant_id and is_active;
    if used >= lim then
      raise exception 'Your % plan includes up to % staff accounts. Upgrade to add more.', plan_name, lim using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger limit_tables before insert on public.dining_tables for each row execute function private.enforce_limits();
create trigger limit_staff before insert or update of is_active on public.memberships for each row execute function private.enforce_limits();

-- --------------------------------------------------------- live order feed
-- Staff screens receive the changed row itself, so they never re-download the list.

create function private.broadcast_order() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare oid uuid; rid uuid;
begin
  if current_setting('app.bulk_load', true) = 'on' then return null; end if;
  if tg_table_name = 'orders' then oid := new.id; else oid := new.order_id; end if;
  rid := new.restaurant_id;
  if oid is null then return null; end if;
  begin
    perform realtime.send(
      (select to_jsonb(o) || jsonb_build_object('bill', (select to_jsonb(b) from bills b where b.order_id = o.id)) from orders o where o.id = oid),
      'order', 'restaurant:' || rid, true);
  exception when others then
    raise warning 'live update skipped: %', sqlerrm;  -- an order must never fail because of this
  end;
  return null;
end $$;

-- Deferred to the end of the transaction, so one action sends the final state.
create constraint trigger orders_live after insert or update on public.orders
  deferrable initially deferred for each row execute function private.broadcast_order();
create constraint trigger bills_live after insert or update on public.bills
  deferrable initially deferred for each row execute function private.broadcast_order();

revoke all on all functions in schema private from public, anon;

create policy staff_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) in (select 'restaurant:' || rid from private.can_read('orders:read') rid));

-- ----------------------------------------------------------------- storage
-- media   (public)  : <restaurant_id>/menu/*, <restaurant_id>/brand/*, avatars/<user_id>/*
-- backups (private) : <restaurant_id>/*

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('media', 'media', true, 512000, array['image/webp','image/jpeg','image/png']),
  ('backups', 'backups', false, 52428800, array['application/zip','application/gzip'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.can_edit_media(p_name text) returns boolean
language sql stable security definer set search_path = public, private, pg_temp as $$
  select case
    when split_part(p_name, '/', 1) = 'avatars' then split_part(p_name, '/', 2) = (select auth.uid())::text
    when split_part(p_name, '/', 2) = 'menu'  then split_part(p_name, '/', 1) in (select rid::text from private.can_write('menu:write') rid)
    when split_part(p_name, '/', 2) = 'brand' then split_part(p_name, '/', 1) in (select rid::text from private.can_write('settings:write') rid)
    else false end;
$$;
revoke all on function private.can_edit_media(text) from public, anon;
grant execute on function private.can_edit_media(text) to authenticated;

create policy rasoios_media_select on storage.objects for select to authenticated using (bucket_id = 'media' and private.can_edit_media(name));
create policy rasoios_media_insert on storage.objects for insert to authenticated with check (bucket_id = 'media' and private.can_edit_media(name));
create policy rasoios_media_delete on storage.objects for delete to authenticated using (bucket_id = 'media' and private.can_edit_media(name));

create policy rasoios_backups_select on storage.objects for select to authenticated
  using (bucket_id = 'backups' and split_part(name, '/', 1) in (select rid::text from private.can_read('backups:manage') rid));
create policy rasoios_backups_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'backups' and split_part(name, '/', 2) = 'uploads' and split_part(name, '/', 1) in (select rid::text from private.can_write('backups:manage') rid));

commit;
