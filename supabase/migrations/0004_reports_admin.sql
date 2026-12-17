-- RasoiOS v2 - 4/4: dashboards, platform admin, backups, daily job

begin;

-- ----------------------------------------------------------------- reports

-- Daily totals worked out from orders, bills and payments. Days use the restaurant's own timezone.
create function private.compute_days(p_rid uuid, p_from date, p_to date) returns setof daily_sales
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare tz text; a timestamptz; z timestamptz;
begin
  select timezone into tz from restaurants where id = p_rid;
  a := p_from::timestamp at time zone tz; z := (p_to + 1)::timestamp at time zone tz;
  return query
  with o as (select (created_at at time zone tz) as local_at, status, items from orders where restaurant_id = p_rid and created_at >= a and created_at < z),
  od as (select local_at::date d, count(*) n, count(*) filter (where status = 'CANCELLED') c from o group by 1),
  oh as (select d, jsonb_object_agg(h, n) j from (select local_at::date d, extract(hour from local_at)::int h, count(*) n from o where status <> 'CANCELLED' group by 1, 2) x group by d),
  oi as (select d, jsonb_object_agg(nm, jsonb_build_array(q, r)) j from (
           select local_at::date d, i->>'name' nm, sum((i->>'quantity')::int) q, sum((i->>'total')::numeric) r
           from o, jsonb_array_elements(items) i where status <> 'CANCELLED' group by 1, 2) x group by d),
  b as (select (paid_at at time zone tz)::date d, count(*) n, sum(total) t, sum(bills.taxable) tx, sum(bills.discount) di, sum(bills.service_charge) sc, sum(bills.cgst) cg, sum(bills.sgst) sg
        from bills where restaurant_id = p_rid and status = 'PAID' and paid_at >= a and paid_at < z group by 1),
  p as (select (created_at at time zone tz)::date d, sum(amount) filter (where method = 'CASH') ca, sum(amount) filter (where method = 'UPI') u, sum(amount) filter (where method = 'CARD') cd
        from payments where restaurant_id = p_rid and created_at >= a and created_at < z group by 1),
  days as (select d from od union select d from b union select d from p)
  select p_rid, days.d, coalesce(od.n,0)::int, coalesce(od.c,0)::int, coalesce(b.n,0)::int, coalesce(b.t,0)::numeric(12,2), coalesce(b.tx,0)::numeric(12,2), coalesce(b.di,0)::numeric(12,2),
    coalesce(b.sc,0)::numeric(12,2), coalesce(b.cg,0)::numeric(12,2), coalesce(b.sg,0)::numeric(12,2), coalesce(p.ca,0)::numeric(12,2), coalesce(p.u,0)::numeric(12,2), coalesce(p.cd,0)::numeric(12,2),
    coalesce(oh.j,'{}'::jsonb), coalesce(oi.j,'{}'::jsonb)
  from days left join od on od.d = days.d left join oh on oh.d = days.d left join oi on oi.d = days.d left join b on b.d = days.d left join p on p.d = days.d;
end $$;

-- Saved totals for finished days, live totals for the last few.
create function private.sales_days(p_rid uuid, p_from date, p_to date) returns setof daily_sales
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare rolled date := (select rolled_to from private.job_state);
begin
  return query select * from daily_sales where restaurant_id = p_rid and day between p_from and least(p_to, rolled);
  if p_to > rolled then return query select * from private.compute_days(p_rid, greatest(p_from, rolled + 1), p_to); end if;
end $$;

create function private.sum_days(p_rid uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public, private, pg_temp as $$
  select jsonb_build_object('orders', coalesce(sum(orders),0), 'cancelled', coalesce(sum(cancelled),0), 'bills', coalesce(sum(bills),0), 'revenue', coalesce(sum(revenue),0),
    'taxable', coalesce(sum(taxable),0), 'discount', coalesce(sum(discount),0), 'service_charge', coalesce(sum(service_charge),0), 'cgst', coalesce(sum(cgst),0), 'sgst', coalesce(sum(sgst),0),
    'cash', coalesce(sum(cash),0), 'upi', coalesce(sum(upi),0), 'card', coalesce(sum(card),0)) from private.sales_days(p_rid, p_from, p_to);
$$;

create function public.report_summary(p_rid uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare span int := p_to - p_from + 1; d daily_sales[];
begin
  perform private.require(p_rid, 'reports:read', false);
  if span not between 1 and 366 then perform private.fail('Choose a range of up to one year.'); end if;
  select array_agg(x) into d from private.sales_days(p_rid, p_from, p_to) x;
  return jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('day', g::date, 'orders', coalesce(x.orders,0), 'bills', coalesce(x.bills,0), 'revenue', coalesce(x.revenue,0), 'taxable', coalesce(x.taxable,0),
               'discount', coalesce(x.discount,0), 'service_charge', coalesce(x.service_charge,0), 'cgst', coalesce(x.cgst,0), 'sgst', coalesce(x.sgst,0), 'cash', coalesce(x.cash,0), 'upi', coalesce(x.upi,0), 'card', coalesce(x.card,0)) order by g)
             from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g left join unnest(d) x on x.day = g::date),
    'totals', private.sum_days(p_rid, p_from, p_to),
    'previous', private.sum_days(p_rid, p_from - span, p_from - 1),
    'hours', (select coalesce(jsonb_object_agg(k, n), '{}') from (select k, sum(v::int) n from unnest(d) x, jsonb_each_text(x.hours) as e(k, v) group by k) h),
    'top_items', (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'quantity', q, 'revenue', r) order by q desc, r desc), '[]') from (
        select k, sum((v->>0)::int) q, sum((v->>1)::numeric) r from unnest(d) x, jsonb_each(x.items) as e(k, v) group by k order by 2 desc, 3 desc limit 15) t));
end $$;

create function public.dashboard(p_rid uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare tz text; today date; since timestamptz;
begin
  perform private.require(p_rid, 'dashboard:read', false);
  select timezone into tz from restaurants where id = p_rid;
  today := (now() at time zone tz)::date; since := today::timestamp at time zone tz;
  return jsonb_build_object(
    'day', today,
    'today', private.sum_days(p_rid, today, today),
    -- Compared up to the same time of day, so a morning is not compared with a full day.
    'yesterday_so_far', (select coalesce(sum(total), 0) from bills where restaurant_id = p_rid and status = 'PAID' and paid_at >= since - interval '1 day' and paid_at < now() - interval '1 day'),
    'last_week_so_far', (select coalesce(sum(total), 0) from bills where restaurant_id = p_rid and status = 'PAID' and paid_at >= since - interval '7 days' and paid_at < now() - interval '7 days'),
    'open_orders', (select count(*) from orders where restaurant_id = p_rid and status in ('PENDING','ACCEPTED','PREPARING','READY') and closed_at is null),
    'unpaid_count', (select count(*) from bills where restaurant_id = p_rid and status in ('PENDING','PARTIAL')),
    'unpaid_amount', (select coalesce(sum(total - paid), 0) from bills where restaurant_id = p_rid and status in ('PENDING','PARTIAL')),
    'upi_to_verify', (select count(*) from bills where restaurant_id = p_rid and status in ('PENDING','PARTIAL') and upi_claimed_at is not null),
    'tables_total', (select count(*) from dining_tables where restaurant_id = p_rid),
    'tables_busy', (select count(distinct table_id) from orders where restaurant_id = p_rid and closed_at is null),
    'sold_out', (select count(*) from menu_items where restaurant_id = p_rid and is_available and not in_stock),
    'setup', jsonb_build_object(
      'menu', exists (select 1 from menu_items where restaurant_id = p_rid),
      'tables', exists (select 1 from dining_tables where restaurant_id = p_rid),
      'upi', exists (select 1 from restaurant_settings where restaurant_id = p_rid and (upi_id <> '' or upi_qr_path is not null)),
      'staff', (select count(*) > 1 from memberships where restaurant_id = p_rid),
      'logo', exists (select 1 from restaurants where id = p_rid and logo_path is not null)));
end $$;

-- ---------------------------------------------------------- platform admin

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
begin if not private.is_admin() then raise exception 'Platform admin access is required.' using errcode = '42501'; end if; end $$;

-- Shows how each restaurant is doing, never its orders or customers.
create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'restaurants', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug, 'city', r.city, 'email', r.email, 'phone', r.phone, 'status', r.status, 'created_at', r.created_at,
        'last_active_at', r.last_active_at, 'plan_id', s.plan_id, 'plan_name', p.name, 'is_free', p.is_free, 'state', private.subscription_state(r.id), 'billing_cycle', s.billing_cycle, 'ends_at', s.ends_at,
        'requested_plan_id', s.requested_plan_id, 'requested_cycle', s.requested_cycle, 'requested_at', s.requested_at,
        'staff', (select count(*) from memberships m where m.restaurant_id = r.id and m.is_active), 'tables', (select count(*) from dining_tables t where t.restaurant_id = r.id),
        'owner', (select jsonb_build_object('id', o.id, 'full_name', o.full_name, 'email', o.email) from memberships m join profiles o on o.id = m.user_id where m.restaurant_id = r.id and m.role = 'OWNER' order by m.created_at limit 1)
      ) order by r.created_at desc), '[]') from restaurants r join subscriptions s on s.restaurant_id = r.id join plans p on p.id = s.plan_id where r.status <> 'DELETED'),
    'pending_users', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'full_name', full_name, 'email', email, 'phone', phone, 'created_at', created_at) order by created_at), '[]') from profiles where status = 'PENDING'),
    'mrr', (select coalesce(sum(case s.billing_cycle when 'YEARLY' then round(p.yearly_price / 12, 2) else p.monthly_price end), 0) from subscriptions s join plans p on p.id = s.plan_id join restaurants r on r.id = s.restaurant_id
            where r.status = 'ACTIVE' and not p.is_free and s.status = 'ACTIVE' and private.subscription_state(r.id) in ('ACTIVE','GRACE')),
    'collected_30d', (select coalesce(sum(amount), 0) from saas_payments where created_at > now() - interval '30 days'),
    'open_support', (select count(*) from support_requests where status <> 'RESOLVED'),
    'database_bytes', pg_database_size(current_database()),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'last_job_run', (select last_run from private.job_state));
end $$;

create function public.admin_set_user_status(p_user_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
begin
  perform private.require_admin();
  if p_user_id = auth.uid() then perform private.fail('You cannot change your own account here.'); end if;
  update profiles set status = p_status where id = p_user_id;
  perform private.audit(null, 'USER_' || p_status, jsonb_build_object('user', p_user_id));
end $$;

create function public.admin_set_restaurant_status(p_rid uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
begin
  perform private.require_admin();
  if p_status not in ('ACTIVE','SUSPENDED') then perform private.fail('Unknown status.'); end if;
  update restaurants set status = p_status where id = p_rid and status <> 'DELETED';
  insert into notifications (restaurant_id, title, message) values (p_rid, case p_status when 'ACTIVE' then 'Workspace reactivated' else 'Workspace suspended' end, left(coalesce(p_reason,''), 1000));
  perform private.audit(p_rid, 'RESTAURANT_' || p_status, jsonb_build_object('reason', p_reason));
end $$;

create function public.admin_extend_trial(p_rid uuid, p_days int) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare s subscriptions; pl plans;
begin
  perform private.require_admin();
  if p_days not between 1 and 90 then perform private.fail('Choose between 1 and 90 days.'); end if;
  select * into s from subscriptions where restaurant_id = p_rid for update;
  select * into pl from plans where id = s.plan_id;
  if pl.is_free then perform private.fail('This restaurant is on the free plan.'); end if;
  if s.status = 'ACTIVE' and private.subscription_state(p_rid) = 'ACTIVE' then perform private.fail('This restaurant has a paid plan. Record a payment instead.'); end if;
  update subscriptions set status = 'TRIALING', ends_at = greatest(coalesce(ends_at, now()), now()) + make_interval(days => p_days), updated_at = now() where restaurant_id = p_rid;
  insert into subscription_events (restaurant_id, event, plan_name, note) values (p_rid, 'TRIAL_EXTENDED', pl.name, p_days || ' days added');
  insert into notifications (restaurant_id, title, message, category) values (p_rid, 'Trial extended', 'Your trial was extended by ' || p_days || ' days.', 'BILLING');
  perform private.audit(p_rid, 'TRIAL_EXTENDED', jsonb_build_object('days', p_days));
end $$;

-- Records money you received and starts or renews the plan. Renewals add to the time that is left.
create function public.admin_record_subscription(p_rid uuid, p_plan_id uuid, p_cycle text, p_amount numeric, p_reference text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare s subscriptions; pl plans; start_at timestamptz := now();
begin
  perform private.require_admin();
  if p_cycle not in ('MONTHLY','YEARLY') or p_amount is null or p_amount < 0 then perform private.fail('Check the amount and billing period.'); end if;
  select * into pl from plans where id = p_plan_id;
  select * into s from subscriptions where restaurant_id = p_rid for update;
  if pl.id is null or pl.is_free or s.restaurant_id is null then perform private.fail('Choose a paid plan.'); end if;
  if s.status = 'ACTIVE' and s.plan_id = pl.id and s.ends_at > now() then start_at := s.ends_at; end if;
  update subscriptions set plan_id = pl.id, status = 'ACTIVE', billing_cycle = p_cycle, ends_at = start_at + case p_cycle when 'YEARLY' then interval '1 year' else interval '1 month' end,
    requested_plan_id = null, requested_cycle = null, requested_at = null, updated_at = now() where restaurant_id = p_rid returning * into s;
  insert into saas_payments (restaurant_id, plan_name, billing_cycle, amount, reference, recorded_by) values (p_rid, pl.name, p_cycle, p_amount, left(coalesce(p_reference,''), 100), auth.uid());
  insert into subscription_events (restaurant_id, event, plan_name, amount, note) values (p_rid, 'PAYMENT_CONFIRMED', pl.name, p_amount, 'Active until ' || to_char(s.ends_at, 'DD Mon YYYY'));
  insert into notifications (restaurant_id, title, message, category) values (p_rid, 'Payment received', pl.name || ' is active until ' || to_char(s.ends_at, 'DD Mon YYYY') || '.', 'BILLING');
  perform private.audit(p_rid, 'SUBSCRIPTION_PAID', jsonb_build_object('plan', pl.code, 'amount', p_amount, 'reference', p_reference));
end $$;

create function public.admin_notify(p_rid uuid, p_title text, p_message text, p_category text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
begin
  perform private.require_admin();
  insert into notifications (restaurant_id, title, message, category) values (p_rid, p_title, p_message, p_category);
  perform private.audit(p_rid, 'NOTIFICATION_SENT', jsonb_build_object('title', p_title));
end $$;

-- Removes a restaurant's data. Payment history and the used-trial record stay. Images are cleaned up by the daily job.
create function public.admin_delete_restaurant(p_rid uuid, p_confirm_slug text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare r restaurants;
begin
  perform private.require_admin();
  select * into r from restaurants where id = p_rid and status <> 'DELETED' for update;
  if r.id is null or r.slug <> p_confirm_slug then perform private.fail('The name you typed does not match.'); end if;
  perform set_config('app.bulk_load', 'on', true);
  perform private.clear_restaurant(p_rid);
  delete from memberships where restaurant_id = p_rid;
  delete from daily_sales where restaurant_id = p_rid;
  delete from backups where restaurant_id = p_rid;
  delete from notifications where restaurant_id = p_rid;
  update restaurants set status = 'DELETED', slug = 'deleted-' || id, name = 'Deleted restaurant', description = '', email = '', phone = '', address = '', gstin = '', logo_path = null where id = p_rid;
  update restaurant_settings set upi_id = '', upi_qr_path = null, receipt_header = '', menu_notice = '' where restaurant_id = p_rid;
  perform private.audit(p_rid, 'RESTAURANT_DELETED', jsonb_build_object('slug', p_confirm_slug));
end $$;

-- -------------------------------------------------------- backup and restore

create function private.clear_restaurant(p_rid uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from payments where restaurant_id = p_rid;
  delete from bills where restaurant_id = p_rid;
  delete from orders where restaurant_id = p_rid;
  delete from customers where restaurant_id = p_rid;
  delete from offers where restaurant_id = p_rid;
  delete from dining_tables where restaurant_id = p_rid;
  delete from dining_areas where restaurant_id = p_rid;
  delete from menu_items where restaurant_id = p_rid;
  delete from menu_categories where restaurant_id = p_rid;
$$;

-- Everything a restaurant owns, as one document. Accounts, passwords and the subscription are not included.
create function public.export_restaurant(p_rid uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare res jsonb; t text; part jsonb;
begin
  select jsonb_build_object('restaurant', to_jsonb(r) - 'status' - 'last_active_at', 'settings', to_jsonb(s)) into res
  from restaurants r join restaurant_settings s on s.restaurant_id = r.id where r.id = p_rid;
  foreach t in array array['menu_categories','menu_items','dining_areas','dining_tables','offers','customers','orders','bills','payments','daily_sales'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from %I x where restaurant_id = $1', t) into part using p_rid;
    res := res || jsonb_build_object(t, part);
  end loop;
  return res;
end $$;

-- Replaces a restaurant's data with an exported document: all of it or, on any error, none of it.
-- restaurant_id is forced on every row, so a file can never write into another restaurant.
create function public.import_restaurant(p_rid uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t text; cols text; first_day date;
begin
  perform set_config('app.bulk_load', 'on', true);   -- no live updates or plan limits while loading
  insert into counters (restaurant_id) values (p_rid) on conflict do nothing;
  perform 1 from counters where restaurant_id = p_rid for update;
  perform private.clear_restaurant(p_rid);
  delete from daily_sales where restaurant_id = p_rid;

  if p ? 'settings' then
    select string_agg(format('%I = coalesce(x.%I, s.%I)', column_name, column_name, column_name), ', ') into cols from information_schema.columns
      where table_schema = 'public' and table_name = 'restaurant_settings' and column_name <> 'restaurant_id';
    execute format('update restaurant_settings s set %s from jsonb_populate_record(null::restaurant_settings, $2) x where s.restaurant_id = $1', cols) using p_rid, p->'settings';
  end if;

  foreach t in array array['menu_categories','menu_items','dining_areas','dining_tables','offers','customers','orders','bills','payments','daily_sales'] loop
    if jsonb_typeof(p->t) = 'array' then
      execute format('insert into %1$I select x.* from jsonb_array_elements($2) e, jsonb_populate_record(null::%1$I, e || jsonb_build_object(''restaurant_id'', $1)) x', t) using p_rid, p->t;
    end if;
  end loop;

  -- A hand-edited file must not link to another restaurant's records.
  if exists (select 1 from bills b join orders o on o.id = b.order_id where b.restaurant_id = p_rid and o.restaurant_id <> p_rid)
     or exists (select 1 from payments y join bills b on b.id = y.bill_id where y.restaurant_id = p_rid and b.restaurant_id <> p_rid)
     or exists (select 1 from orders o join dining_tables d on d.id = o.table_id where o.restaurant_id = p_rid and d.restaurant_id <> p_rid)
     or exists (select 1 from offers f join menu_categories c on c.id = f.category_id where f.restaurant_id = p_rid and c.restaurant_id <> p_rid) then
    perform private.fail('This file contains records from another restaurant.');
  end if;

  -- Continue numbering after the highest restored number; never go back and reuse one.
  update counters set
    next_order = greatest(next_order, (select max(substring(order_number from '(\d{1,8})$')::int) + 1 from orders where restaurant_id = p_rid)),
    next_bill  = greatest(next_bill,  (select max(substring(bill_number from '(\d{1,8})$')::int) + 1 from bills where restaurant_id = p_rid))
  where restaurant_id = p_rid;

  select min(created_at)::date - 1 into first_day from orders where restaurant_id = p_rid;
  if first_day is not null then
    insert into daily_sales select * from private.compute_days(p_rid, first_day, (select rolled_to from private.job_state)) on conflict do nothing;
  end if;
end $$;

-- --------------------------------------------------------------- daily job

create function public.run_daily_job() returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare job private.job_state; r record; upto date := (now() at time zone 'UTC')::date - 3; expired int := 0; warned int := 0; stale int; settings platform_settings;
begin
  select * into job from private.job_state for update;
  select * into settings from platform_settings;

  -- Subscriptions that ran out (after the grace days).
  for r in select s.restaurant_id, p.name from subscriptions s join plans p on p.id = s.plan_id join restaurants x on x.id = s.restaurant_id and x.status <> 'DELETED'
           where s.status in ('TRIALING','ACTIVE') and s.ends_at + make_interval(days => settings.grace_days) < now() loop
    update subscriptions set status = 'EXPIRED', updated_at = now() where restaurant_id = r.restaurant_id;
    insert into subscription_events (restaurant_id, event, plan_name) values (r.restaurant_id, 'EXPIRED', r.name);
    insert into notifications (restaurant_id, title, message, category) values (r.restaurant_id, 'Your plan has expired', 'Your data is safe and you can still view it. Choose a plan to take new orders again.', 'BILLING');
    expired := expired + 1;
  end loop;

  -- Reminders 7, 3 and 1 days before the end, once a day at most.
  for r in select s.restaurant_id, s.status, ceil(extract(epoch from s.ends_at - now()) / 86400)::int days from subscriptions s join restaurants x on x.id = s.restaurant_id and x.status = 'ACTIVE'
           where s.status in ('TRIALING','ACTIVE') and s.ends_at > now() and ceil(extract(epoch from s.ends_at - now()) / 86400) in (7, 3, 1)
             and (job.last_run is null or job.last_run < now() - interval '12 hours') loop
    insert into notifications (restaurant_id, title, message, category) values (r.restaurant_id,
      case r.status when 'TRIALING' then 'Trial ends in ' else 'Plan ends in ' end || r.days || case r.days when 1 then ' day' else ' days' end, 'Choose a plan on the Subscription page to keep taking orders.', 'BILLING');
    warned := warned + 1;
  end loop;

  -- Orders nobody closed for a day stop showing as open.
  update orders set closed_at = now() where closed_at is null and updated_at < now() - interval '24 hours';
  get diagnostics stale = row_count;

  -- Save totals for finished days. Three days are left live, for late payments and corrections.
  if upto > job.rolled_to then
    for r in select id from restaurants where status <> 'DELETED' loop
      insert into daily_sales select * from private.compute_days(r.id, greatest(job.rolled_to + 1, date '2000-01-01'), upto) on conflict do nothing;
    end loop;
  end if;

  delete from audit_logs where created_at < now() - interval '180 days';
  delete from notifications where created_at < now() - interval '90 days';
  delete from private.rate_limits where window_start < now() - interval '1 day';
  update private.job_state set rolled_to = greatest(rolled_to, upto), last_run = now();
  return jsonb_build_object('expired', expired, 'reminders', warned, 'closed_stale_orders', stale);
end $$;

-- Old closed orders, with their bills and payments, ready to be archived to Storage.
create function public.export_old_orders(p_rid uuid) returns jsonb
language sql stable security definer set search_path = public, private, pg_temp as $$
  with o as (select * from orders where restaurant_id = p_rid and closed_at is not null
               and created_at < now() - make_interval(days => (select archive_after_days from platform_settings))
               and created_at < (select rolled_to from private.job_state) order by created_at limit 2000)
  select jsonb_build_object('count', (select count(*) from o), 'from', (select min(created_at) from o), 'to', (select max(created_at) from o),
    'ids', (select coalesce(jsonb_agg(id), '[]') from o), 'orders', (select coalesce(jsonb_agg(to_jsonb(o)), '[]') from o),
    'bills', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from bills b where b.order_id in (select id from o)),
    'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from payments p join bills b on b.id = p.bill_id where b.order_id in (select id from o)));
$$;

-- Removes exactly the orders that were archived. Bills and payments stay in the database.
create function public.delete_archived_orders(p_rid uuid, p_ids jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  perform set_config('app.bulk_load', 'on', true);
  delete from orders where restaurant_id = p_rid and closed_at is not null and id in (select value::uuid from jsonb_array_elements_text(p_ids));
  get diagnostics n = row_count;
  return n;
end $$;

-- Uploaded images that nothing uses any more.
create function public.unused_media() returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  with used as (
    select image_path p from menu_items where image_path is not null
    union select logo_path from restaurants where logo_path is not null
    union select upi_qr_path from restaurant_settings where upi_qr_path is not null
    union select avatar_path from profiles where avatar_path is not null)
  select o.name from storage.objects o where o.bucket_id = 'media' and o.created_at < now() - interval '2 days'
    and not exists (select 1 from used where o.name = used.p or o.name = regexp_replace(used.p, '(\.\w+)$', '_t\1')) limit 500;
$$;

-- ------------------------------------------------------------- who may call

revoke all on all functions in schema private from public, anon;

do $$
declare f text;
begin
  foreach f in array array['report_summary(uuid,date,date)','dashboard(uuid)','admin_overview()','admin_set_user_status(uuid,text)','admin_set_restaurant_status(uuid,text,text)',
    'admin_extend_trial(uuid,int)','admin_record_subscription(uuid,uuid,text,numeric,text)','admin_notify(uuid,text,text,text)','admin_delete_restaurant(uuid,text)',
    'export_restaurant(uuid)','import_restaurant(uuid,jsonb)','run_daily_job()','export_old_orders(uuid)','delete_archived_orders(uuid,jsonb)','unused_media()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['report_summary(uuid,date,date)','dashboard(uuid)','admin_overview()','admin_set_user_status(uuid,text)','admin_set_restaurant_status(uuid,text,text)',
    'admin_extend_trial(uuid,int)','admin_record_subscription(uuid,uuid,text,numeric,text)','admin_notify(uuid,text,text,text)','admin_delete_restaurant(uuid,text)'] loop
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

commit;
