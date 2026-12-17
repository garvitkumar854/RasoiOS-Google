-- ============================================================================
-- RasoiOS - Supabase setup (run ONCE)
--
-- Supabase Dashboard -> SQL Editor -> New query -> paste this whole file -> Run.
-- Expected result: "Success. No rows returned".  Safe to run again (idempotent).
--
-- What this creates (and that is ALL RasoiOS uses in Supabase):
--   1. Table    rasoios_app_state      - the application data (one JSON document)
--   2. Function rasoios_save_state()   - safe, atomic save (prevents lost updates)
--   3. Bucket   rasoios-backups        - private storage for restaurant backup ZIPs
--
-- Security: the browser never talks to Supabase. Only the RasoiOS server does, using
-- the service-role/secret key, which bypasses RLS. RLS is switched on with NO policies,
-- so the public anon/publishable key can read and write NOTHING here.
-- ============================================================================

-- 1. Application state ---------------------------------------------------------
create table if not exists public.rasoios_app_state (
  id          text primary key,
  state_json  jsonb       not null,
  version     bigint      not null default 1,
  updated_at  timestamptz not null default now()
);

alter table public.rasoios_app_state enable row level security;
-- (intentionally no policies: only the service-role key can access this table)

-- 2. Atomic compare-and-swap save ----------------------------------------------
-- Returns the new version number, or -1 when someone else saved first.
create or replace function public.rasoios_save_state(
  p_id               text,
  p_expected_version bigint,
  p_state            jsonb
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  new_version bigint;
begin
  if p_expected_version = 0 then
    insert into rasoios_app_state (id, state_json, version, updated_at)
    values (p_id, p_state, 1, now())
    on conflict (id) do nothing
    returning version into new_version;
    return coalesce(new_version, -1);
  end if;

  update rasoios_app_state
     set state_json = p_state,
         version    = version + 1,
         updated_at = now()
   where id = p_id
     and version = p_expected_version
  returning version into new_version;

  return coalesce(new_version, -1);
end;
$$;

revoke all on function public.rasoios_save_state(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.rasoios_save_state(text, bigint, jsonb) to service_role;

-- 3. Private storage bucket for backups ----------------------------------------
insert into storage.buckets (id, name, public)
values ('rasoios-backups', 'rasoios-backups', false)
on conflict (id) do update set public = false;

-- 4. Clean-up of objects created by older versions of this project ---------------
-- (They were never used by the app. Uncomment ONLY if you ran the old script and want them gone.)
-- drop table if exists payments, bills, orders, menu_items, menu_categories, restaurants,
--   trial_eligibility, users, subscription_plans cascade;
-- drop function if exists app_current_restaurant_id();
-- delete from storage.buckets where id = 'rasoios-media';
