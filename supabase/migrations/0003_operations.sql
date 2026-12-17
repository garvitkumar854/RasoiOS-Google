-- RasoiOS v2 - 3/4: accounts, ordering, billing, subscriptions
-- Each function is one transaction. Prices and tax are always computed here, never taken from the browser.

begin;

-- ----------------------------------------------------------------- helpers

create function private.fail(p_message text) returns void language plpgsql as $$
begin raise exception '%', p_message using errcode = 'P0001'; end $$;

create function private.require(p_rid uuid, p_permission text, p_write boolean default true) returns void
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
begin
  if p_rid is null or p_rid not in (select private.can_read(p_permission)) then
    raise exception 'You do not have permission to do this.' using errcode = '42501';
  end if;
  if p_write and p_rid not in (select private.can_write(p_permission)) then
    raise exception 'Your plan has expired, so this workspace is read-only. Renew from the Subscription page.' using errcode = 'P0001';
  end if;
end $$;

create function private.audit(p_rid uuid, p_action text, p_detail jsonb default '{}') returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into audit_logs (restaurant_id, actor_id, action, detail) values (p_rid, (select auth.uid()), p_action, p_detail);
$$;

-- Returns false when the caller has used up its allowance.
create function private.allow(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = private, pg_temp as $$
declare n int;
begin
  insert into rate_limits as r (key) values (p_key)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into n;
  return n <= p_max;
end $$;

create function public.check_rate_limit(p_key text, p_max int, p_seconds int) returns boolean
language sql security definer set search_path = private, pg_temp as $$ select private.allow(p_key, p_max, p_seconds) $$;

create function private.is_open(p_hours jsonb, p_tz text, p_at timestamptz default now()) returns boolean
language plpgsql stable as $$
declare t time := (p_at at time zone p_tz)::time; d int := extract(isodow from p_at at time zone p_tz);
        today jsonb; yday jsonb;
begin
  if p_hours = '{}'::jsonb then return true; end if;
  today := p_hours -> d::text;
  yday := p_hours -> (case when d = 1 then 7 else d - 1 end)::text;
  if today is not null then
    if (today->>0)::time < (today->>1)::time then
      if t >= (today->>0)::time and t < (today->>1)::time then return true; end if;
    elsif t >= (today->>0)::time then return true;             -- closes after midnight
    end if;
  end if;
  return yday is not null and (yday->>0)::time >= (yday->>1)::time and t < (yday->>1)::time;
end $$;

-- ----------------------------------------------------------------- session

create function public.get_me() returns jsonb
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
          'plan_id', pl.id, 'plan_name', pl.name, 'is_free', pl.is_free, 'has_kds', pl.has_kds, 'has_backups', pl.has_backups,
          'max_tables', pl.max_tables, 'max_staff', pl.max_staff, 'requested_plan_id', s.requested_plan_id)
      ) order by r.created_at)
      from memberships m join restaurants r on r.id = m.restaurant_id and r.status <> 'DELETED'
      join subscriptions s on s.restaurant_id = r.id join plans pl on pl.id = s.plan_id
      where m.user_id = uid and m.is_active and p.status = 'ACTIVE'), '[]'))
  into result from profiles p where p.id = uid;
  return result;
end $$;

create function public.password_changed() returns void
language sql security definer set search_path = public, pg_temp as $$
  update profiles set must_change_password = false where id = auth.uid();
$$;

create function public.onboard_restaurant(p jsonb) returns uuid
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare me profiles; pl plans; free_plan plans; rid uuid; base text; s text; n int := 0; hash text; trial boolean := false;
begin
  select * into me from profiles where id = auth.uid() and status = 'ACTIVE';
  if me.id is null then perform private.fail('Your account is waiting for approval.'); end if;
  if length(trim(coalesce(p->>'name',''))) < 2 then perform private.fail('Enter your restaurant name.'); end if;
  if (select count(*) from memberships where user_id = me.id and role = 'OWNER') >= 5 then
    perform private.fail('You can own up to 5 restaurants. Contact support to add more.');
  end if;

  select * into pl from plans where id = (p->>'plan_id')::uuid and is_active;
  if pl.id is null then perform private.fail('Choose a plan.'); end if;
  select * into free_plan from plans where is_free and is_active order by sort_order limit 1;

  base := coalesce(nullif(trim(both '-' from left(regexp_replace(lower(p->>'name'), '[^a-z0-9]+', '-', 'g'), 48)), ''), 'restaurant');
  s := base;
  while exists (select 1 from restaurants where slug = s) loop n := n + 1; s := base || '-' || n; end loop;

  insert into restaurants (slug, name, description, email, phone, address, city, state, postal_code, gstin)
  values (s, trim(p->>'name'), coalesce(p->>'description',''), coalesce(p->>'email', me.email), coalesce(p->>'phone',''),
          coalesce(p->>'address',''), coalesce(p->>'city',''), coalesce(p->>'state',''), coalesce(p->>'postal_code',''), upper(coalesce(p->>'gstin','')))
  returning id into rid;
  insert into restaurant_settings (restaurant_id, gst_enabled, receipt_header) values (rid, coalesce(p->>'gstin','') <> '', trim(p->>'name'));
  insert into counters (restaurant_id) values (rid);

  if pl.is_free then
    insert into subscriptions (restaurant_id, plan_id, status) values (rid, pl.id, 'ACTIVE');
  else
    hash := encode(sha256(convert_to(me.email, 'utf8')), 'hex');
    if pl.trial_days > 0 then
      insert into trial_claims (email_hash, restaurant_id) values (hash, rid) on conflict do nothing;
      trial := found;
    end if;
    if trial then
      insert into subscriptions (restaurant_id, plan_id, status, billing_cycle, ends_at)
      values (rid, pl.id, 'TRIALING', coalesce(p->>'billing_cycle','MONTHLY'), now() + make_interval(days => pl.trial_days));
    else
      -- Trial already used: start on the free plan and record the paid plan as a request.
      insert into subscriptions (restaurant_id, plan_id, status, requested_plan_id, requested_cycle, requested_at)
      values (rid, coalesce(free_plan.id, pl.id), case when free_plan.id is null then 'EXPIRED' else 'ACTIVE' end,
              pl.id, coalesce(p->>'billing_cycle','MONTHLY'), now());
    end if;
  end if;

  insert into memberships (restaurant_id, user_id, role) values (rid, me.id, 'OWNER');
  insert into dining_areas (restaurant_id, name) values (rid, 'Main dining');
  insert into subscription_events (restaurant_id, event, plan_name, note)
  values (rid, case when trial then 'TRIAL_STARTED' else 'CREATED' end, pl.name,
          case when trial then pl.trial_days || '-day trial' when pl.is_free then 'Free plan' else 'Trial already used; paid plan requested' end);
  perform private.audit(rid, 'RESTAURANT_CREATED', jsonb_build_object('slug', s, 'trial', trial));
  return rid;
end $$;

create function public.list_staff(p_rid uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
begin
  perform private.require(p_rid, 'staff:read', false);
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'user_id', m.user_id, 'role', m.role, 'is_active', m.is_active,
    'created_at', m.created_at, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'avatar_path', p.avatar_path) order by m.created_at)
    from memberships m join profiles p on p.id = m.user_id where m.restaurant_id = p_rid), '[]');
end $$;

-- ------------------------------------------------------------ order pricing

-- Turns [{menu_item_id, quantity, variant_id, addon_ids, notes}] into priced lines from the live menu.
create function private.price_lines(p_rid uuid, p_lines jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare line jsonb; it menu_items; v jsonb; a jsonb; ads jsonb; addon text; unit numeric; qty int; res jsonb := '[]';
begin
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    perform private.fail('Add at least one item to the order.');
  end if;
  for line in select * from jsonb_array_elements(p_lines) loop
    select * into it from menu_items where id = (line->>'menu_item_id')::uuid and restaurant_id = p_rid and is_available and in_stock;
    if it.id is null then perform private.fail('An item in your order is sold out. Please refresh the menu.'); end if;
    qty := (line->>'quantity')::int;
    if qty is null or qty not between 1 and 50 then perform private.fail('Quantity must be between 1 and 50.'); end if;

    unit := it.price; v := null; ads := '[]';
    if nullif(line->>'variant_id', '') is not null then
      select e into v from jsonb_array_elements(it.variants) e where e->>'id' = line->>'variant_id';
      if v is null then perform private.fail('That option for ' || it.name || ' is no longer available.'); end if;
      unit := unit + (v->>'price_delta')::numeric;
    end if;
    for addon in select distinct jsonb_array_elements_text(coalesce(line->'addon_ids', '[]')) loop
      a := null;
      select e into a from jsonb_array_elements(it.addons) e where e->>'id' = addon;
      if a is null then perform private.fail('An add-on for ' || it.name || ' is no longer available.'); end if;
      unit := unit + (a->>'price')::numeric;
      ads := ads || jsonb_build_object('name', a->>'name', 'price', (a->>'price')::numeric);
    end loop;
    unit := round(greatest(unit, 0), 2);

    res := res || jsonb_build_object('menu_item_id', it.id, 'category_id', it.category_id, 'name', it.name, 'food_type', it.food_type,
      'quantity', qty, 'unit_price', unit, 'variant', v->>'name', 'addons', ads, 'total', unit * qty, 'notes', left(coalesce(line->>'notes',''), 200));
  end loop;
  return res;
end $$;

-- GST: discount first, then service charge, then tax on both. Each part is rounded, so the parts add up to the total.
-- Must match shared/money.ts (a test compares them).
create function private.compute_totals(p_items jsonb, p_settings restaurant_settings, p_offer offers) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare sub numeric; eligible numeric; disc numeric := 0; taxable numeric; svc numeric; c numeric := 0; s numeric := 0;
begin
  select coalesce(sum((i->>'total')::numeric), 0),
         coalesce(sum((i->>'total')::numeric) filter (where p_offer.category_id is null or i->>'category_id' = p_offer.category_id::text), 0)
    into sub, eligible from jsonb_array_elements(p_items) i;
  if p_offer.id is not null and sub >= p_offer.min_order then
    disc := case p_offer.discount_type when 'FIXED' then least(eligible, p_offer.discount_value)
                                       else round(eligible * p_offer.discount_value / 100, 2) end;
  end if;
  taxable := sub - disc;
  svc := round(taxable * p_settings.service_charge_percent / 100, 2);
  if p_settings.gst_enabled then
    c := round((taxable + svc) * p_settings.cgst_percent / 100, 2);
    s := round((taxable + svc) * p_settings.sgst_percent / 100, 2);
  end if;
  return jsonb_build_object('subtotal', sub, 'discount', disc, 'taxable', taxable, 'service_charge', svc, 'cgst', c, 'sgst', s, 'total', taxable + svc + c + s);
end $$;

create function private.create_order(p_rid uuid, p_table dining_tables, p_source text, p jsonb) returns orders
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare o orders; n int; lines jsonb; tel text := trim(coalesce(p->>'guest_phone','')); gname text := left(trim(coalesce(p->>'guest_name','')), 80);
        key text := coalesce(p->>'idempotency_key','');
begin
  if length(key) not between 8 and 120 then perform private.fail('Please refresh the page and try again.'); end if;
  if tel <> '' and tel !~ '^\+?[0-9 ()-]{6,20}$' then perform private.fail('Enter a valid phone number.'); end if;

  -- Locking the counter puts this restaurant's new orders in a queue: no duplicate numbers, no double orders.
  perform 1 from counters where restaurant_id = p_rid for update;
  select * into o from orders where restaurant_id = p_rid and idempotency_key = key;
  if o.id is not null then return o; end if;

  lines := private.price_lines(p_rid, p->'items');
  update counters set next_order = next_order + 1 where restaurant_id = p_rid returning next_order - 1 into n;
  insert into orders (restaurant_id, table_id, table_label, order_number, idempotency_key, source, guest_name, guest_phone, notes, items, subtotal, history)
  values (p_rid, p_table.id, p_table.number || case when p_table.name <> '' then ' · ' || p_table.name else '' end,
    (select upper(left(slug, 2)) from restaurants where id = p_rid) || '-' || n, key, p_source, gname, tel, left(coalesce(p->>'notes',''), 300), lines,
    (select sum((i->>'total')::numeric) from jsonb_array_elements(lines) i),
    jsonb_build_array(jsonb_build_object('status', 'PENDING', 'at', now(), 'by', auth.uid())))
  returning * into o;

  if tel <> '' then
    insert into customers as c (restaurant_id, phone, name) values (p_rid, tel, coalesce(nullif(gname,''), 'Guest'))
    on conflict (restaurant_id, phone) do update set
      visit_count = c.visit_count + (c.last_visit_at < now() - interval '4 hours')::int,   -- several orders in one meal = one visit
      name = coalesce(nullif(excluded.name, 'Guest'), c.name), last_visit_at = now();
  end if;
  update restaurants set last_active_at = now() where id = p_rid and last_active_at < now() - interval '1 hour';
  return o;
end $$;

-- ------------------------------------------------------------ staff orders

create function public.place_order(p_rid uuid, p_table_id uuid, p jsonb) returns orders
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables;
begin
  perform private.require(p_rid, 'orders:create');
  select * into t from dining_tables where id = p_table_id and restaurant_id = p_rid;
  if t.id is null then perform private.fail('Choose a table.'); end if;
  return private.create_order(p_rid, t, 'WAITER', p);
end $$;

create function private.apply_bill_totals(p_bill_id uuid, p_items jsonb, p_offer offers) returns bills
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare b bills; st restaurant_settings; t jsonb;
begin
  select * into b from bills where id = p_bill_id for update;
  select * into st from restaurant_settings where restaurant_id = b.restaurant_id;
  t := private.compute_totals(p_items, st, p_offer);
  if (t->>'total')::numeric < b.paid then perform private.fail('The new total is less than the amount already paid.'); end if;
  update bills set offer_code = p_offer.code, subtotal = (t->>'subtotal')::numeric, discount = (t->>'discount')::numeric,
    taxable = (t->>'taxable')::numeric, service_charge = (t->>'service_charge')::numeric, cgst = (t->>'cgst')::numeric, sgst = (t->>'sgst')::numeric,
    total = (t->>'total')::numeric,
    cgst_percent = case when st.gst_enabled then st.cgst_percent else 0 end, sgst_percent = case when st.gst_enabled then st.sgst_percent else 0 end,
    -- A bill of zero (a 100% offer) is settled at once; no payment can be recorded against it.
    status = case when b.paid >= (t->>'total')::numeric then 'PAID' when b.paid > 0 then 'PARTIAL' else 'PENDING' end,
    paid_at = case when b.paid >= (t->>'total')::numeric then now() end
  where id = p_bill_id returning * into b;
  if b.status = 'PAID' then update orders set closed_at = now(), updated_at = now() where id = b.order_id and status = 'SERVED'; end if;
  return b;
end $$;

create function public.edit_order(p_order_id uuid, p jsonb) returns orders
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare o orders; b bills; ofr offers; lines jsonb;
begin
  select * into o from orders where id = p_order_id for update;
  perform private.require(o.restaurant_id, 'orders:edit_draft');
  if o.status not in ('PENDING','ACCEPTED') then perform private.fail('This order is already being prepared. Add a new order instead.'); end if;
  select * into b from bills where order_id = o.id and status <> 'VOID';
  if b.status = 'PAID' then perform private.fail('This order is already paid.'); end if;
  lines := private.price_lines(o.restaurant_id, p->'items');
  update orders set items = lines, subtotal = (select sum((i->>'total')::numeric) from jsonb_array_elements(lines) i),
    notes = left(coalesce(p->>'notes', notes), 300), updated_at = now() where id = o.id returning * into o;
  if b.id is not null then
    select * into ofr from offers where restaurant_id = o.restaurant_id and code = b.offer_code;
    perform private.apply_bill_totals(b.id, lines, ofr);
  end if;
  return o;
end $$;

create function public.set_order_status(p_order_id uuid, p_status text, p_reason text default '') returns orders
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare o orders; b bills; kitchen boolean;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then perform private.fail('Order not found.'); end if;
  kitchen := o.restaurant_id in (select private.can_read('kitchen:update'));
  if kitchen then perform private.require(o.restaurant_id, 'kitchen:update');
  else
    -- Waiters may serve a ready order or cancel one the kitchen has not accepted.
    perform private.require(o.restaurant_id, 'orders:create');
    if not ((p_status = 'SERVED' and o.status = 'READY') or (p_status = 'CANCELLED' and o.status = 'PENDING')) then
      raise exception 'Only the kitchen or a manager can do this.' using errcode = '42501';
    end if;
  end if;
  if p_status not in ('PENDING','ACCEPTED','PREPARING','READY','SERVED','CANCELLED') then perform private.fail('Unknown order status.'); end if;
  if o.status = p_status then return o; end if;
  if o.status in ('SERVED','CANCELLED') then perform private.fail('This order is already ' || lower(o.status) || '.'); end if;

  select * into b from bills where order_id = o.id for update;
  if p_status = 'CANCELLED' and b.id is not null then
    if b.paid > 0 then perform private.fail('This order has a payment recorded, so it cannot be cancelled.'); end if;
    update bills set status = 'VOID' where id = b.id;
  end if;
  update orders set status = p_status, updated_at = now(), cancel_reason = case when p_status = 'CANCELLED' then left(coalesce(p_reason,''), 200) else '' end,
    history = history || jsonb_build_object('status', p_status, 'at', now(), 'by', auth.uid()),
    closed_at = case when p_status = 'CANCELLED' or (p_status = 'SERVED' and b.status = 'PAID') then now() end
  where id = o.id returning * into o;
  return o;
end $$;

-- ----------------------------------------------------------------- billing

create function private.find_offer(p_rid uuid, p_code text) returns offers
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare ofr offers;
begin
  if nullif(trim(coalesce(p_code,'')), '') is null then return null; end if;
  select * into ofr from offers where restaurant_id = p_rid and code = upper(trim(p_code)) and is_active;
  if ofr.id is null then perform private.fail('That offer code is not active.'); end if;
  if now() not between ofr.starts_at and ofr.ends_at then perform private.fail('That offer code is not valid today.'); end if;
  return ofr;
end $$;

create function private.ensure_bill(p_order orders, p_offer offers) returns bills
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare b bills; n int;
begin
  if p_order.status = 'CANCELLED' then perform private.fail('This order was cancelled.'); end if;
  select * into b from bills where order_id = p_order.id;
  if b.id is null then
    update counters set next_bill = next_bill + 1 where restaurant_id = p_order.restaurant_id returning next_bill - 1 into n;
    insert into bills (restaurant_id, order_id, order_number, table_label, bill_number, subtotal, taxable, total)
    values (p_order.restaurant_id, p_order.id, p_order.order_number, p_order.table_label, 'INV-' || lpad(n::text, 6, '0'), 0, 0, 0) returning * into b;
  elsif b.status = 'PAID' then
    perform private.fail('This bill is already paid.');
  end if;
  return private.apply_bill_totals(b.id, p_order.items, p_offer);
end $$;

-- Creates the bill, or recalculates it with a different offer code.
create function public.create_bill(p_order_id uuid, p_offer_code text default null) returns bills
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare o orders; ofr offers;
begin
  select * into o from orders where id = p_order_id for update;
  perform private.require(o.restaurant_id, 'billing:write');
  ofr := private.find_offer(o.restaurant_id, p_offer_code);
  if ofr.id is not null and o.subtotal < ofr.min_order then
    perform private.fail('This offer needs a minimum order of ₹' || ofr.min_order || '.');
  end if;
  return private.ensure_bill(o, ofr);
end $$;

-- p_legs: [{method, amount, reference}]. One leg is a normal payment, several legs are a split payment.
create function public.record_payment(p_bill_id uuid, p_legs jsonb, p_note text default '') returns bills
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare b bills; o orders; leg jsonb; amt numeric; added numeric := 0;
begin
  -- Same lock order as everywhere else (order, then bill) so two actions never deadlock.
  select o2.* into o from orders o2 join bills b2 on b2.order_id = o2.id where b2.id = p_bill_id for update of o2;
  select * into b from bills where id = p_bill_id for update;
  perform private.require(b.restaurant_id, 'payments:verify');
  if b.status in ('PAID','VOID') then perform private.fail('This bill is already ' || lower(b.status) || '.'); end if;
  if jsonb_typeof(p_legs) is distinct from 'array' or jsonb_array_length(p_legs) not between 1 and 6 then perform private.fail('Enter a payment.'); end if;
  for leg in select * from jsonb_array_elements(p_legs) loop
    amt := round((leg->>'amount')::numeric, 2);
    if amt is null or amt <= 0 then perform private.fail('Payment amount must be more than zero.'); end if;
    added := added + amt;
    insert into payments (restaurant_id, bill_id, method, amount, reference, note, verified_by)
    values (b.restaurant_id, b.id, leg->>'method', amt, left(coalesce(leg->>'reference',''), 100), left(coalesce(p_note,''), 200), auth.uid());
  end loop;
  if b.paid + added > b.total then perform private.fail('That is more than the ₹' || (b.total - b.paid) || ' still due.'); end if;
  update bills set paid = paid + added, status = case when paid + added >= total then 'PAID' else 'PARTIAL' end,
    paid_at = case when paid + added >= total then now() end where id = b.id returning * into b;
  if b.status = 'PAID' and o.status = 'SERVED' then update orders set closed_at = now(), updated_at = now() where id = o.id; end if;
  perform private.audit(b.restaurant_id, 'PAYMENT_RECORDED', jsonb_build_object('bill', b.bill_number, 'amount', added));
  return b;
end $$;

create function public.rotate_table_qr(p_table_id uuid) returns text
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables;
begin
  select * into t from dining_tables where id = p_table_id;
  perform private.require(t.restaurant_id, 'tables:write');
  update dining_tables set qr_token = replace(gen_random_uuid()::text, '-', ''), qr_enabled = true where id = t.id returning * into t;
  return t.qr_token;
end $$;

-- ------------------------------------------------------------ guest (QR) side

create function private.qr_table(p_slug text, p_token text) returns dining_tables
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare t dining_tables;
begin
  select dt.* into t from dining_tables dt join restaurants r on r.id = dt.restaurant_id
  where dt.qr_token = p_token and r.slug = p_slug and r.status = 'ACTIVE' and dt.qr_enabled;
  if t.id is null then perform private.fail('This QR code is no longer valid. Please ask your waiter.'); end if;
  return t;
end $$;

-- The menu is the same for every table, so it is cached by the CDN (see server/app.ts). No private data here.
create function public.get_public_menu(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('name', r.name, 'slug', r.slug, 'description', r.description, 'city', r.city, 'logo_path', r.logo_path, 'brand_color', s.brand_color, 'menu_notice', s.menu_notice),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'name_hi', c.name_hi) order by c.sort_order, c.name) from menu_categories c where c.restaurant_id = r.id and c.is_active), '[]'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category_id', i.category_id, 'name', i.name, 'name_hi', i.name_hi, 'description', i.description,
        'image_path', i.image_path, 'price', i.price, 'food_type', i.food_type, 'spice_level', i.spice_level, 'tags', i.tags, 'is_bestseller', i.is_bestseller,
        'in_stock', i.in_stock, 'variants', i.variants, 'addons', i.addons) order by i.sort_order, i.name)
      from menu_items i join menu_categories c on c.id = i.category_id and c.is_active where i.restaurant_id = r.id and i.is_available), '[]'))
  from restaurants r join restaurant_settings s on s.restaurant_id = r.id where r.slug = p_slug and r.status = 'ACTIVE';
$$;

create function public.get_qr_table(p_slug text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); s restaurant_settings; tz text;
begin
  select * into s from restaurant_settings where restaurant_id = t.restaurant_id;
  select timezone into tz from restaurants where id = t.restaurant_id;
  return jsonb_build_object('table_number', t.number, 'table_name', t.name, 'require_guest_phone', s.require_guest_phone,
    'gst_enabled', s.gst_enabled, 'cgst_percent', s.cgst_percent, 'sgst_percent', s.sgst_percent, 'service_charge_percent', s.service_charge_percent,
    'accepting_orders', s.qr_ordering_enabled and private.is_open(s.opening_hours, tz) and private.subscription_state(t.restaurant_id) in ('TRIALING','ACTIVE','GRACE'));
end $$;

create function private.guest_order(p_order orders) returns jsonb
language sql stable security definer set search_path = public, private, pg_temp as $$
  select jsonb_build_object('id', p_order.id, 'order_number', p_order.order_number, 'status', p_order.status, 'items', p_order.items, 'created_at', p_order.created_at,
    'totals', coalesce((select jsonb_build_object('subtotal', b.subtotal, 'discount', b.discount, 'service_charge', b.service_charge, 'cgst', b.cgst, 'sgst', b.sgst, 'total', b.total) from bills b where b.order_id = p_order.id),
                       private.compute_totals(p_order.items, s, null)),
    'payment_status', coalesce((select b.status from bills b where b.order_id = p_order.id), 'PENDING'),
    'amount_due', (select b.total - b.paid from bills b where b.order_id = p_order.id),
    'upi_claimed', exists (select 1 from bills b where b.order_id = p_order.id and b.upi_claimed_at is not null),
    'upi_id', s.upi_id, 'upi_qr_path', s.upi_qr_path)
  from restaurant_settings s where s.restaurant_id = p_order.restaurant_id;
$$;

create function public.place_qr_order(p_slug text, p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); s restaurant_settings; tz text; o orders;
begin
  if private.subscription_state(t.restaurant_id) not in ('TRIALING','ACTIVE','GRACE') then perform private.fail('Online ordering is not available right now. Please ask your waiter.'); end if;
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

create function public.get_qr_order(p_slug text, p_token text, p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); o orders;
begin
  select * into o from orders where id = p_order_id and table_id = t.id;
  if o.id is null then return null; end if;
  return private.guest_order(o);
end $$;

-- "I have paid" only tells the cashier to check. It never marks a bill as paid.
create function public.mark_upi_submitted(p_slug text, p_token text, p_order_id uuid) returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare t dining_tables := private.qr_table(p_slug, p_token); o orders; b bills;
begin
  select * into o from orders where id = p_order_id and table_id = t.id for update;
  if o.id is null then perform private.fail('Order not found.'); end if;
  select * into b from bills where order_id = o.id;
  if b.id is null then b := private.ensure_bill(o, null); end if;
  if b.status in ('PENDING','PARTIAL') and b.upi_claimed_at is null then update bills set upi_claimed_at = now() where id = b.id; end if;
  return private.guest_order(o);
end $$;

create function public.submit_support(p_name text, p_email text, p_subject text, p_message text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
begin
  if length(trim(p_name)) not between 2 and 100 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 180
     or length(trim(p_subject)) not between 3 and 150 or length(trim(p_message)) not between 10 and 2000 then
    perform private.fail('Please fill in every field. The message needs at least 10 characters.');
  end if;
  if not private.allow('support', 30, 3600) or not private.allow('support:' || lower(p_email), 3, 3600) then
    perform private.fail('We have received several messages. Please try again later.');
  end if;
  insert into support_requests (name, email, subject, message) values (trim(p_name), lower(trim(p_email)), trim(p_subject), trim(p_message));
end $$;

-- ------------------------------------------------------------ subscription

-- A paid plan is only a request here. It starts when the platform admin records the payment.
create function public.request_plan_change(p_rid uuid, p_plan_id uuid, p_cycle text) returns void
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare pl plans; n int;
begin
  perform private.require(p_rid, 'subscription:manage', false);   -- allowed even when expired
  select * into pl from plans where id = p_plan_id and is_active;
  if pl.id is null or p_cycle not in ('MONTHLY','YEARLY') then perform private.fail('Choose a plan.'); end if;
  if pl.is_free then
    select count(*) into n from dining_tables where restaurant_id = p_rid;
    if n > pl.max_tables then perform private.fail('The free plan includes ' || pl.max_tables || ' tables. Remove ' || (n - pl.max_tables) || ' first.'); end if;
    select count(*) into n from memberships where restaurant_id = p_rid and is_active;
    if n > pl.max_staff then perform private.fail('The free plan includes ' || pl.max_staff || ' staff. Deactivate ' || (n - pl.max_staff) || ' first.'); end if;
    update subscriptions set plan_id = pl.id, status = 'ACTIVE', ends_at = null, requested_plan_id = null, requested_cycle = null, requested_at = null, updated_at = now() where restaurant_id = p_rid;
  else
    update subscriptions set requested_plan_id = pl.id, requested_cycle = p_cycle, requested_at = now(), updated_at = now() where restaurant_id = p_rid;
  end if;
  insert into subscription_events (restaurant_id, event, plan_name, amount, note)
  values (p_rid, case when pl.is_free then 'MOVED_TO_FREE' else 'PLAN_REQUESTED' end, pl.name,
          case p_cycle when 'YEARLY' then pl.yearly_price else pl.monthly_price end, case when pl.is_free then '' else 'Waiting for payment confirmation' end);
  perform private.audit(p_rid, 'PLAN_REQUESTED', jsonb_build_object('plan', pl.code, 'cycle', p_cycle));
end $$;

-- ------------------------------------------------------------- who may call

revoke all on all functions in schema private from public, anon;

do $$
declare f text;
begin
  foreach f in array array['check_rate_limit(text,int,int)','get_me()','password_changed()','onboard_restaurant(jsonb)','list_staff(uuid)',
    'place_order(uuid,uuid,jsonb)','edit_order(uuid,jsonb)','set_order_status(uuid,text,text)','create_bill(uuid,text)','record_payment(uuid,jsonb,text)',
    'rotate_table_qr(uuid)','get_public_menu(text)','get_qr_table(text,text)','place_qr_order(text,text,jsonb)','get_qr_order(text,text,uuid)',
    'mark_upi_submitted(text,text,uuid)','submit_support(text,text,text,text)','request_plan_change(uuid,uuid,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['get_me()','password_changed()','onboard_restaurant(jsonb)','list_staff(uuid)',
    'place_order(uuid,uuid,jsonb)','edit_order(uuid,jsonb)','set_order_status(uuid,text,text)','create_bill(uuid,text)','record_payment(uuid,jsonb,text)',
    'rotate_table_qr(uuid)','request_plan_change(uuid,uuid,text)'] loop
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  foreach f in array array['get_public_menu(text)','get_qr_table(text,text)','place_qr_order(text,text,jsonb)','get_qr_order(text,text,uuid)',
    'mark_upi_submitted(text,text,uuid)','submit_support(text,text,text,text)'] loop
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;

commit;
