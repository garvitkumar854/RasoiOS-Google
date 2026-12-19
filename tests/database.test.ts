import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { billTotals } from '../shared/money';
import { FEATURES } from '../shared/plans';
import { ROLE_PERMISSIONS, STAFF_ROLES } from '../shared/rbac';
import { createRestaurant, createTestDb, Fixture, order, TestDb } from './db';

let db: TestDb;
let a: Fixture;
let b: Fixture;
let admin: string;

before(async () => {
  // Includes an unused table from an old build, which must be moved aside rather than break the setup.
  db = await createTestDb('create table public.orders (id text);');
  a = await createRestaurant(db, 'Spice Courtyard');
  b = await createRestaurant(db, 'Dakshin Coastal');
  admin = await db.addUser('Platform Admin');
  await db.sql('insert into platform_admins values ($1)', [admin]);
});

const denied = /permission|row-level security|kitchen or a manager|admin access/i;

test('old unused tables are kept in a separate schema', async () => {
  assert.equal((await db.sql(`select to_regclass('legacy_unused.orders') is not null as moved`))[0].moved, true);
});

test('roles in SQL match shared/rbac.ts', async () => {
  for (const role of STAFF_ROLES) {
    const rows = await db.sql('select permission from private.role_permissions where role = $1', [role]);
    assert.deepEqual(rows.map((r) => r.permission).sort(), [...ROLE_PERMISSIONS[role]].sort(), role);
  }
});

test('a restaurant can never read or change another restaurant', async () => {
  await db.call(b.owner, 'place_order', b.rid, b.table, order(b, 1, { guest_phone: '9876543210' }));
  const [bo] = await db.sql('select id from orders where restaurant_id = $1', [b.rid]);
  const bill = await db.call(b.owner, 'create_bill', bo.id, null);
  await db.call(b.owner, 'record_payment', bill.id, [{ method: 'CASH', amount: 10 }], '');

  const tables = await db.sql(`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'restaurant_id' and table_name <> 'trial_claims'`);
  assert.ok(tables.length >= 15);
  for (const { table_name } of tables) {
    const seen = await db
      .as(a.owner, `select count(*)::int n from ${table_name} where restaurant_id = $1`, [b.rid])
      .catch((e) => (assert.match(e.message, denied), [{ n: 0 }]));
    assert.equal(seen[0].n, 0, `${table_name} leaks`);
    const anon = await db.as('anon', `select count(*)::int n from ${table_name}`).catch(() => [{ n: 0 }]);
    assert.equal(anon[0].n, 0, `${table_name} is public`);
  }
  assert.equal((await db.as(a.owner, 'update menu_items set price = 1 where id = $1 returning id', [b.item])).length, 0);
  assert.equal((await db.as(a.owner, 'delete from dining_tables where id = $1 returning id', [b.table])).length, 0);
  await assert.rejects(db.as(a.owner, `insert into menu_categories (restaurant_id, name) values ($1, 'x')`, [b.rid]), denied);
  await assert.rejects(db.as(a.owner, `insert into menu_items (restaurant_id, category_id, name, price) values ($1, $2, 'x', 1)`, [a.rid, b.category]), /foreign key/);
  await assert.rejects(db.call(a.owner, 'place_order', b.rid, b.table, order(b)), denied);
  await assert.rejects(db.call(a.owner, 'set_order_status', bo.id, 'ACCEPTED', ''), denied);
  await assert.rejects(db.call(a.owner, 'create_bill', bo.id, null), denied);
  await assert.rejects(db.call(a.owner, 'record_payment', bill.id, [{ method: 'CASH', amount: 1 }], ''), denied);
  await assert.rejects(db.call(a.owner, 'report_summary', b.rid, '2026-01-01', '2026-01-02'), denied);
  await assert.rejects(db.call(a.owner, 'dashboard', b.rid), denied);
  await assert.rejects(db.call(a.owner, 'list_staff', b.rid), denied);
});

test('server-only functions and secrets are closed to the browser', async () => {
  for (const who of ['anon', a.owner]) {
    for (const call of [`export_restaurant('${a.rid}')`, `import_restaurant('${a.rid}', '{}')`, 'run_daily_job()', `check_rate_limit('x', 1, 1)`, 'unused_media()']) {
      await assert.rejects(db.as(who, `select public.${call}`), /permission denied/, `${who} ${call}`);
    }
    await assert.rejects(db.as(who, 'select * from legacy_credentials'), /permission denied/);
    await assert.rejects(db.as(who, 'select * from private.counters'), /permission denied/);
  }
});

test('nobody can promote themselves', async () => {
  await assert.rejects(db.as(a.owner, `update profiles set status = 'ACTIVE' where id = $1`, [a.owner]), /permission denied/);
  await assert.rejects(db.as(a.owner, 'insert into platform_admins values ($1)', [a.owner]), /permission denied/);
  await assert.rejects(db.as(a.owner, `update subscriptions set status = 'ACTIVE'`), /permission denied/);
  await assert.rejects(db.as(a.owner, `update memberships set role = 'OWNER' where user_id = $1`, [a.staff.WAITER]), denied);
  assert.equal((await db.as(a.staff.MANAGER, `update memberships set role = 'RESTAURANT_ADMIN' where user_id = $1 returning id`, [a.staff.MANAGER])).length, 0);
  assert.equal((await db.as(a.owner, `update memberships set role = 'CHEF' where user_id = $1 returning id`, [a.owner])).length, 0);
  await assert.rejects(db.call(a.owner, 'admin_overview'), denied);
  await assert.rejects(db.call(a.owner, 'admin_record_subscription', a.rid, null, 'YEARLY', 0, ''), denied);
});

test('each role can only do its own job', async () => {
  const o = await db.call(a.staff.WAITER, 'place_order', a.rid, a.table, order(a));
  await assert.rejects(db.call(a.staff.CHEF, 'place_order', a.rid, a.table, order(a)), denied);
  await assert.rejects(db.call(a.staff.CASHIER, 'place_order', a.rid, a.table, order(a)), denied);
  await assert.rejects(db.call(a.staff.WAITER, 'set_order_status', o.id, 'ACCEPTED', ''), denied);
  await assert.rejects(db.call(a.staff.WAITER, 'create_bill', o.id, null), denied);
  await assert.rejects(db.call(a.staff.CHEF, 'create_bill', o.id, null), denied);
  await assert.rejects(db.as(a.staff.WAITER, `insert into menu_categories (restaurant_id, name) values ($1, 'x')`, [a.rid]), denied);
  assert.equal((await db.as(a.staff.WAITER, 'select * from customers')).length, 0);
  assert.equal((await db.as(a.staff.CHEF, 'select * from payments')).length, 0);
  assert.equal((await db.as(a.staff.MANAGER, `update restaurant_settings set upi_id = 'thief@upi' returning 1`)).length, 0);
  for (const s of ['ACCEPTED', 'PREPARING', 'READY']) await db.call(a.staff.CHEF, 'set_order_status', o.id, s, '');
  assert.equal((await db.call(a.staff.WAITER, 'set_order_status', o.id, 'SERVED', '')).status, 'SERVED');
});

test('prices come from the menu, and bad input is refused', async () => {
  const o = await db.call(a.owner, 'place_order', a.rid, a.table, order(a, 2, {}, { variant_id: 'full', addon_ids: ['mint', 'mint'], unit_price: 1, total: 1 }));
  assert.equal(o.subtotal, 650);
  assert.deepEqual([o.items[0].unit_price, o.items[0].variant, o.items[0].addons.length], [325, 'Full', 1]);
  await assert.rejects(db.call(a.owner, 'place_order', a.rid, a.table, order(a, 0)), /Quantity/);
  await assert.rejects(db.call(a.owner, 'place_order', a.rid, a.table, order(a, 1, {}, { variant_id: 'nope' })), /no longer available/);
  await assert.rejects(db.call(a.owner, 'place_order', a.rid, a.table, order(b)), /sold out/);
  await assert.rejects(db.call(a.owner, 'place_order', a.rid, b.table, order(a)), /Choose a table/);
  await db.as(a.owner, 'update menu_items set in_stock = false where id = $1', [a.item]);
  await assert.rejects(db.call(a.owner, 'place_order', a.rid, a.table, order(a)), /sold out/);
  await db.as(a.owner, 'update menu_items set in_stock = true where id = $1', [a.item]);
});

test('a repeated order is not created twice, and numbers have no gaps', async () => {
  const input = order(a);
  const first = await db.call(a.owner, 'place_order', a.rid, a.table, input);
  const again = await db.call(a.owner, 'place_order', a.rid, a.table, input);
  assert.equal(first.id, again.id);
  const many = await Promise.all(Array.from({ length: 8 }, () => db.call(a.owner, 'place_order', a.rid, a.table, order(a))));
  const numbers = many.map((o) => Number(o.order_number.split('-')[1])).sort((x, y) => x - y);
  assert.deepEqual(numbers, numbers.map((_, i) => numbers[0] + i));
  assert.equal(numbers[0], Number(first.order_number.split('-')[1]) + 1);
});

test('bill totals match shared/money.ts for many combinations', async () => {
  const other = '11111111-1111-4111-8111-111111111111';
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const lines = Array.from({ length: 1 + rnd(5) }, () => ({ category_id: rnd(2) ? a.category : other, total: rnd(200000) / 100 }));
    const tax = { gst_enabled: rnd(4) > 0, cgst_percent: rnd(1000) / 100, sgst_percent: rnd(1000) / 100, service_charge_percent: rnd(1500) / 100 };
    const discount_type = rnd(2) ? ('FIXED' as const) : ('PERCENTAGE' as const);
    const offer = rnd(3) ? { id: other, discount_type, discount_value: 1 + rnd(9900) / 100, min_order: rnd(50000) / 100, category_id: rnd(2) ? a.category : null } : null;
    const [{ t }] = await db.sql(
      'select private.compute_totals($1, jsonb_populate_record(null::restaurant_settings, $2), jsonb_populate_record(null::offers, $3)) t',
      [JSON.stringify(lines), tax, offer ?? {}]
    );
    assert.deepEqual(t, billTotals(lines, tax, offer), JSON.stringify({ lines, tax, offer }));
  }
  // The worked example from version 1's demo data.
  assert.equal(billTotals([{ category_id: 'x', total: 990 }], { gst_enabled: true, cgst_percent: 2.5, sgst_percent: 2.5, service_charge_percent: 5 }).total, 1091.48);
});

test('billing: edits update the bill, split payments, no overpayment, locked once paid', async () => {
  const o = await db.call(a.owner, 'place_order', a.rid, a.table, order(a, 5));
  let bill = await db.call(a.staff.CASHIER, 'create_bill', o.id, null);
  assert.equal(bill.total, 1050);
  await db.as(
    a.owner,
    `insert into offers (restaurant_id, code, title, discount_type, discount_value, min_order, ends_at) values ($1, 'TEN', 'Ten off', 'PERCENTAGE', 10, 500, now() + interval '1 day')`,
    [a.rid]
  );
  bill = await db.call(a.staff.CASHIER, 'create_bill', o.id, 'ten');
  assert.deepEqual([bill.discount, bill.total], [100, 945]);
  await db.call(a.staff.WAITER, 'edit_order', o.id, { items: [{ menu_item_id: a.item, quantity: 10 }] });
  [bill] = await db.sql('select * from bills where id = $1', [bill.id]);
  assert.equal(Number(bill.total), 1890);

  const pay = (legs: object[]) => db.call(a.staff.CASHIER, 'record_payment', bill.id, legs, '');
  await assert.rejects(pay([{ method: 'CASH', amount: 5000 }]), /still due/);
  await assert.rejects(pay([{ method: 'CASH', amount: -5 }]), /more than zero/);
  assert.equal((await pay([{ method: 'CASH', amount: 890 }])).status, 'PARTIAL');
  await assert.rejects(db.call(a.owner, 'set_order_status', o.id, 'CANCELLED', 'x'), /payment recorded/);
  assert.equal((await pay([{ method: 'UPI', amount: 600, reference: 'r1' }, { method: 'CARD', amount: 400 }])).status, 'PAID');
  await assert.rejects(pay([{ method: 'CASH', amount: 1 }]), /already paid/);
  await assert.rejects(db.call(a.owner, 'edit_order', o.id, { items: [{ menu_item_id: a.item, quantity: 1 }] }), /already paid/);
  assert.equal((await db.sql('select closed_at from orders where id = $1', [o.id]))[0].closed_at, null);
  assert.ok((await db.call(a.owner, 'set_order_status', o.id, 'SERVED', '')).closed_at);
});

test('QR ordering: token, pause, opening hours, phone rule, and payment claims', async () => {
  const qr = (f: Fixture, o: object, token = f.token) => db.call('anon', 'place_qr_order', f.slug, token, o);
  const set = (sql: string) => db.as(b.owner, `update restaurant_settings set ${sql}`);
  await assert.rejects(qr(b, order(b), 'wrong'), /no longer valid/);
  await assert.rejects(qr(b, order(b), a.token), /no longer valid/);
  const placed = await qr(b, order(b, 1, { guest_name: 'Meera', guest_phone: '98111 22334' }));
  assert.equal(placed.totals.total, 210);
  assert.equal(placed.restaurant_id, undefined);
  assert.equal(await db.call('anon', 'get_qr_order', a.slug, a.token, placed.id), null);

  const claimed = await db.call('anon', 'mark_upi_submitted', b.slug, b.token, placed.id);
  assert.deepEqual([claimed.upi_claimed, claimed.payment_status], [true, 'PENDING']);

  await set('require_guest_phone = true');
  await assert.rejects(qr(b, order(b)), /phone number/);
  await set('require_guest_phone = false, qr_ordering_enabled = false');
  await assert.rejects(qr(b, order(b)), /paused/);
  await set(`qr_ordering_enabled = true, opening_hours = '{"9":["00:00","00:01"]}'`);
  await assert.rejects(qr(b, order(b)), /closed right now/);
  await set(`opening_hours = '{}'`);

  const menu = await db.call('anon', 'get_public_menu', b.slug);
  assert.equal(menu.items.length, 1);
  assert.equal(JSON.stringify(menu).includes('upi'), false);

  const fresh = await db.call(b.owner, 'rotate_table_qr', b.table);
  await assert.rejects(qr(b, order(b)), /no longer valid/);
  b.token = fresh;
  let blocked = 0;
  for (let i = 0; i < 10; i++) await qr(b, order(b)).catch((e) => (assert.match(e.message, /Too many/), blocked++));
  assert.ok(blocked >= 2);
});

test('opening hours work past midnight', async () => {
  const open = async (at: string) => (await db.sql(`select private.is_open('{"5":["18:00","02:00"]}', 'Asia/Kolkata', $1) o`, [at]))[0].o;
  assert.equal(await open('2026-12-18 19:00+05:30'), true); // Friday evening
  assert.equal(await open('2026-12-19 01:30+05:30'), true); // still Friday's shift
  assert.equal(await open('2026-12-19 03:00+05:30'), false);
  assert.equal(await open('2026-12-18 12:00+05:30'), false);
});

test('live updates go only to that restaurant, once per action', async () => {
  await db.sql('delete from realtime.messages');
  await db.call(a.owner, 'place_order', a.rid, a.table, order(a));
  const sent = await db.sql('select topic, payload from realtime.messages');
  assert.deepEqual(sent.map((m) => m.topic), [`restaurant:${a.rid}`]);
  assert.equal(sent[0].payload.status, 'PENDING');
  const listen = (who: string, rid: string) =>
    db.pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.uid', $1, true), set_config('realtime.topic', $2, true)`, [who, `restaurant:${rid}`]);
      await tx.exec('set local role authenticated');
      return (await tx.query('select * from realtime.messages')).rows.length;
    });
  assert.ok((await listen(a.staff.CHEF, a.rid)) > 0);
  assert.equal(await listen(b.owner, a.rid), 0);
});

test('image uploads are limited to your own folders', async () => {
  const put = (who: string, bucket: string, name: string) => db.as(who, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]);
  await put(a.owner, 'media', `${a.rid}/menu/x.webp`);
  await put(a.staff.CHEF, 'media', `avatars/${a.staff.CHEF}/x.webp`);
  await put(a.owner, 'backups', `${a.rid}/uploads/x.zip`);
  for (const [who, bucket, name] of [
    [a.owner, 'media', `${b.rid}/menu/x.webp`],
    [a.staff.WAITER, 'media', `${a.rid}/menu/x.webp`],
    [a.staff.MANAGER, 'media', `${a.rid}/brand/x.webp`],
    [a.owner, 'media', `avatars/${b.owner}/x.webp`],
    [a.owner, 'media', 'x.webp'],
    [a.owner, 'backups', `${b.rid}/uploads/x.zip`],
    [a.staff.MANAGER, 'backups', `${a.rid}/uploads/x.zip`],
  ]) {
    await assert.rejects(put(who, bucket, name), denied, name);
  }
  assert.equal((await db.as(b.owner, `select * from storage.objects where bucket_id = 'backups'`)).length, 0);
});

test('plan limits, trial once per account, and read-only after expiry', async () => {
  const free = await createRestaurant(db, 'Tiny Cafe', 'FREE_BASIC');
  const [area] = await db.sql('select id from dining_areas where restaurant_id = $1', [free.rid]);
  const addTable = (n: number) => db.as(free.owner, 'insert into dining_tables (restaurant_id, area_id, number) values ($1, $2, $3)', [free.rid, area.id, `N${n}`]);
  for (let i = 0; i < 5; i++) await addTable(i);
  await assert.rejects(addTable(9), /up to 6 tables/);
  // Free plan can still run an order from start to finish.
  const fo = await db.call(free.owner, 'place_order', free.rid, free.table, order(free));
  assert.equal((await db.call(free.owner, 'set_order_status', fo.id, 'SERVED', '')).status, 'SERVED');

  const c = await createRestaurant(db, 'Trial House', 'STARTER');
  const state = async (rid: string) => (await db.sql('select private.subscription_state($1) s', [rid]))[0].s;
  assert.equal(await state(c.rid), 'TRIALING');
  const [starter] = await db.sql(`select id from plans where code = 'STARTER'`);
  const second = await db.call(c.owner, 'onboard_restaurant', { name: 'Second Try', plan_id: starter.id });
  const [sub] = await db.sql('select s.*, p.is_free from subscriptions s join plans p on p.id = s.plan_id where restaurant_id = $1', [second]);
  assert.deepEqual([sub.is_free, sub.requested_plan_id], [true, starter.id]);

  // Asking for a bigger plan gives nothing until payment is recorded.
  const [big] = await db.sql(`select id from plans where code = 'ENTERPRISE'`);
  await db.call(c.owner, 'request_plan_change', c.rid, big.id, 'MONTHLY');
  assert.equal((await db.sql('select plan_id from subscriptions where restaurant_id = $1', [c.rid]))[0].plan_id, starter.id);

  await db.sql(`update subscriptions set ends_at = now() - interval '1 day' where restaurant_id = $1`, [c.rid]);
  assert.equal(await state(c.rid), 'GRACE');
  await db.call(c.owner, 'place_order', c.rid, c.table, order(c));
  await db.sql(`update subscriptions set ends_at = now() - interval '4 days' where restaurant_id = $1`, [c.rid]);
  assert.equal(await state(c.rid), 'EXPIRED');
  await assert.rejects(db.call(c.owner, 'place_order', c.rid, c.table, order(c)), /read-only/);
  await assert.rejects(db.call('anon', 'place_qr_order', c.slug, c.token, order(c)), /not available/);
  assert.equal((await db.as(c.owner, 'update menu_items set price = 1 where restaurant_id = $1 returning id', [c.rid])).length, 0);
  assert.equal((await db.as(c.owner, 'select * from menu_items where restaurant_id = $1', [c.rid])).length, 1, 'can still view');
  await db.call(c.owner, 'request_plan_change', c.rid, big.id, 'YEARLY');

  assert.ok((await db.call('service_role', 'run_daily_job')).expired >= 1);
  await db.call(admin, 'admin_record_subscription', c.rid, big.id, 'MONTHLY', 5499, 'UTR1');
  assert.equal(await state(c.rid), 'ACTIVE');
  const end = async () => new Date((await db.sql('select ends_at from subscriptions where restaurant_id = $1', [c.rid]))[0].ends_at).getTime();
  const firstEnd = await end();
  await db.call(admin, 'admin_record_subscription', c.rid, big.id, 'MONTHLY', 5499, 'UTR2');
  assert.ok((await end()) - firstEnd > 27 * 86400_000, 'renewal adds to the remaining time');
  await db.call(c.owner, 'place_order', c.rid, c.table, order(c));
});

test('new accounts wait for approval; suspended restaurants are closed', async () => {
  const pending = await db.addUser('New Person', 'PENDING');
  const [plan] = await db.sql(`select id from plans where code = 'STARTER'`);
  await assert.rejects(db.call(pending, 'onboard_restaurant', { name: 'Nope', plan_id: plan.id }), /waiting for approval/);
  await assert.rejects(db.call(pending, 'admin_set_user_status', pending, 'ACTIVE'), denied);
  await db.call(admin, 'admin_set_user_status', pending, 'ACTIVE');
  const rid = await db.call(pending, 'onboard_restaurant', { name: 'Yes', plan_id: plan.id });
  assert.equal((await db.call(pending, 'get_me')).workspaces.length, 1);
  await db.call(admin, 'admin_set_restaurant_status', rid, 'SUSPENDED', 'test');
  assert.equal((await db.as(pending, 'select * from restaurants')).length, 0);
  assert.equal((await db.call(pending, 'get_me')).workspaces[0].status, 'SUSPENDED');
});

test('reports use Indian days and agree before and after the daily job and archiving', async () => {
  const r = await createRestaurant(db, 'Report Cafe');
  const add = async (at: string, qty: number) => {
    const o = await db.call(r.owner, 'place_order', r.rid, r.table, order(r, qty));
    const bill = await db.call(r.owner, 'create_bill', o.id, null);
    await db.call(r.owner, 'record_payment', bill.id, [{ method: 'CASH', amount: bill.total }], '');
    await db.call(r.owner, 'set_order_status', o.id, 'SERVED', '');
    await db.sql('update orders set created_at = $2 where id = $1', [o.id, at]);
    await db.sql('update bills set created_at = $2, paid_at = $2 where id = $1', [bill.id, at]);
    await db.sql('update payments set created_at = $2 where bill_id = $1', [bill.id, at]);
  };
  await add('2026-03-01 01:00+05:30', 1); // 28 Feb in UTC, 1 March in India
  await add('2026-03-01 13:00+05:30', 2);
  await add('2026-03-02 20:00+05:30', 3);
  await db.sql(`update private.job_state set rolled_to = '2000-01-01'`);
  await db.sql('delete from daily_sales');
  const report = () => db.call(r.owner, 'report_summary', r.rid, '2026-03-01', '2026-03-02');
  const live = await report();
  assert.deepEqual(live.days.map((d: any) => [d.day, d.orders, d.revenue]), [['2026-03-01', 2, 630], ['2026-03-02', 1, 630]]);
  assert.deepEqual(live.top_items, [{ name: 'Paneer Tikka', quantity: 6, revenue: 1200 }]);
  assert.deepEqual(live.hours, { 1: 1, 13: 1, 20: 1 });

  await db.call('service_role', 'run_daily_job');
  assert.deepEqual(await report(), live);

  const old = await db.call('service_role', 'export_old_orders', r.rid);
  assert.equal(old.count, 3);
  assert.equal(await db.call('service_role', 'delete_archived_orders', r.rid, JSON.stringify(old.ids)), 3);
  assert.equal((await db.sql('select count(*)::int n from bills where restaurant_id = $1', [r.rid]))[0].n, 3, 'bills are kept');
  assert.deepEqual(await report(), live);
  assert.equal((await db.call(r.owner, 'dashboard', r.rid)).today.orders, 0);
});

test('backup and restore returns the same data and touches nobody else', async () => {
  const snapshot = async (rid: string) => {
    const d = await db.call('service_role', 'export_restaurant', rid);
    for (const k of Object.keys(d)) if (Array.isArray(d[k])) d[k].sort((x: any, y: any) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
    return d;
  };
  const original = await snapshot(a.rid);
  const other = await snapshot(b.rid);
  await db.sql('delete from realtime.messages');
  await db.as(a.owner, 'update menu_items set price = 999 where id = $1', [a.item]);
  await db.call('service_role', 'import_restaurant', a.rid, original);
  const restored = await snapshot(a.rid);
  assert.deepEqual({ ...restored, daily_sales: 0 }, { ...original, daily_sales: 0 });
  assert.deepEqual(await snapshot(b.rid), other);
  assert.equal((await db.sql('select * from realtime.messages')).length, 0);
  const next = await db.call(a.owner, 'place_order', a.rid, a.table, order(a));
  assert.ok(!original.orders.some((o: any) => o.order_number === next.order_number));

  // Another restaurant's file: same ids, so it is refused and nothing changes.
  await assert.rejects(db.call('service_role', 'import_restaurant', a.rid, other), /duplicate key/);
  const unbilled = other.orders.find((o: any) => !other.bills.some((x: any) => x.order_id === o.id));
  const tampered = { ...original, bills: [{ ...original.bills[0], id: '22222222-2222-4222-8222-222222222222', order_id: unbilled.id }], payments: [] };
  await assert.rejects(db.call('service_role', 'import_restaurant', a.rid, tampered), /another restaurant/);
  assert.ok((await db.sql('select count(*)::int n from orders where restaurant_id = $1', [a.rid]))[0].n > 5);
});

test('platform admin: overview and delete', async () => {
  const gone = await createRestaurant(db, 'Closing Down');
  const o = await db.call(admin, 'admin_overview');
  assert.ok(o.restaurants.some((r: any) => r.id === gone.rid && r.owner.email));
  assert.ok(o.database_bytes > 0 && o.mrr >= 5499);
  await assert.rejects(db.call(admin, 'admin_delete_restaurant', gone.rid, 'wrong'), /does not match/);
  await db.call(admin, 'admin_delete_restaurant', gone.rid, gone.slug);
  assert.equal((await db.sql('select count(*)::int n from menu_items where restaurant_id = $1', [gone.rid]))[0].n, 0);
  assert.equal((await db.sql('select count(*)::int n from trial_claims where restaurant_id = $1', [gone.rid]))[0].n, 1, 'trial stays used');
  assert.equal((await db.call(gone.owner, 'get_me')).workspaces.length, 0);
});

test('website visitors can read active plans and nothing else', async () => {
  await db.sql(`update plans set is_active = false where code = 'ENTERPRISE'`);
  const plans = await db.as('anon', 'select code from plans');
  assert.equal(plans.length, 3);
  for (const table of ['profiles', 'restaurants', 'orders', 'customers', 'platform_settings']) await assert.rejects(db.as('anon', `select * from ${table}`), /permission denied/);
  await db.sql('update plans set is_active = true');
});

test('a 100% offer settles the bill at once and frees the table', async () => {
  const f = await createRestaurant(db, 'Free Meal');
  await db.as(f.owner, `insert into offers (restaurant_id, code, title, discount_type, discount_value, ends_at) values ($1, 'STAFF100', 'Staff meal', 'PERCENTAGE', 100, now() + interval '1 day')`, [f.rid]);
  const o = await db.call(f.owner, 'place_order', f.rid, f.table, order(f));
  await db.call(f.owner, 'set_order_status', o.id, 'SERVED', '');
  const bill = await db.call(f.owner, 'create_bill', o.id, 'STAFF100');
  assert.deepEqual([bill.total, bill.status], [0, 'PAID']);
  const [saved] = await db.sql('select closed_at from orders where id = $1', [o.id]);
  assert.ok(saved.closed_at);
});

test('plan features in SQL match shared/plans.ts', async () => {
  const [{ def }] = await db.sql(`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'plans_known_features'`);
  assert.deepEqual([...def.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), FEATURES.map((f) => f.code).sort());
  const plans = await db.sql('select code, features from plans order by sort_order');
  for (const p of plans) assert.ok(p.features.includes('qr_ordering'), p.code);
  assert.ok(plans.find((p) => p.code === 'GROWTH').features.includes('waiter_call'));
  assert.ok(!plans.find((p) => p.code === 'FREE_BASIC').features.includes('offers'));
});

test('features follow the plan: offers, dishes limit, QR ordering, brand colour', async () => {
  const free = await createRestaurant(db, 'Thali Corner', 'FREE_BASIC');
  const me = await db.call(free.owner, 'get_me');
  const sub = me.workspaces.find((w: { restaurant_id: string }) => w.restaurant_id === free.rid).subscription;
  assert.deepEqual([sub.features, sub.max_menu_items, 'has_kds' in sub], [['qr_ordering'], 60, false]);

  const offer = (rid: string, who: string) => db.as(who, `insert into offers (restaurant_id, code, title, discount_type, discount_value, ends_at) values ($1, 'LUNCH10', 'Lunch', 'PERCENTAGE', 10, now() + interval '7 days') returning id`, [rid]);
  await assert.rejects(offer(free.rid, free.owner), /does not include offers/);
  await offer(a.rid, a.owner);

  await db.as(free.owner, `insert into menu_items (restaurant_id, category_id, name, price) select $1, $2, 'Dish ' || n, 100 from generate_series(1, 59) n`, [free.rid, free.category]);
  await assert.rejects(db.as(free.owner, `insert into menu_items (restaurant_id, category_id, name, price) values ($1, $2, 'One more', 100)`, [free.rid, free.category]), /up to 60 dishes/);

  await db.sql(`update restaurant_settings set brand_color = '#1D4ED8' where restaurant_id in ($1, $2)`, [free.rid, a.rid]);
  assert.equal((await db.call('anon', 'get_public_menu', free.slug)).restaurant.brand_color, null, 'no branding on the free plan');
  assert.equal((await db.call('anon', 'get_public_menu', a.slug)).restaurant.brand_color, '#1D4ED8');

  await db.sql(`update plans set features = '{}' where code = 'FREE_BASIC'`);
  try {
    const t = await db.call('anon', 'get_qr_table', free.slug, free.token);
    assert.deepEqual([t.accepting_orders, t.can_call, t.branded], [false, false, false]);
    await assert.rejects(db.call('anon', 'place_qr_order', free.slug, free.token, order(free)), /not/i);
  } finally {
    await db.sql(`update plans set features = '{qr_ordering}' where code = 'FREE_BASIC'`);
  }
});

test('guests can call a waiter; staff see it live and answer it', async () => {
  await db.sql('delete from realtime.messages');
  const t = await db.call('anon', 'get_qr_table', a.slug, a.token);
  assert.deepEqual([t.can_call, t.branded, t.calls], [true, true, []]);

  let calls = await db.call('anon', 'call_waiter', a.slug, a.token, 'WATER');
  assert.deepEqual(calls.map((c: { kind: string; status: string }) => [c.kind, c.status]), [['WATER', 'OPEN']]);
  const id = calls[0].id;
  const sent = await db.sql(`select topic from realtime.messages where event = 'call'`);
  assert.deepEqual(sent.map((m) => m.topic), [`restaurant:${a.rid}`]);

  // Quick repeat taps change nothing; asking again after a minute reminds the staff.
  await db.call('anon', 'call_waiter', a.slug, a.token, 'WATER');
  assert.equal((await db.sql('select repeats from service_calls where id = $1', [id]))[0].repeats, 0);
  await db.sql(`update service_calls set updated_at = now() - interval '2 minutes' where id = $1`, [id]);
  await db.call('anon', 'call_waiter', a.slug, a.token, 'WATER');
  assert.equal((await db.sql('select repeats from service_calls where id = $1', [id]))[0].repeats, 1);

  // Who can see and answer it.
  assert.equal((await db.as(a.staff.WAITER, 'select id from service_calls where restaurant_id = $1', [a.rid])).length, 1);
  assert.equal((await db.as(a.staff.CHEF, 'select id from service_calls')).length, 0);
  assert.equal((await db.as(b.owner, 'select id from service_calls')).length, 0);
  await assert.rejects(db.call(a.staff.CHEF, 'answer_call', id, false), denied);
  await assert.rejects(db.call(b.owner, 'answer_call', id, true), denied);
  await assert.rejects(db.call('anon', 'answer_call', id, true), /permission/);
  await db.call(a.staff.WAITER, 'answer_call', id, false);
  assert.equal((await db.call('anon', 'get_qr_calls', a.slug, a.token))[0].status, 'ACKNOWLEDGED');
  await db.call(a.staff.WAITER, 'answer_call', id, true);
  assert.deepEqual(await db.call('anon', 'get_qr_calls', a.slug, a.token), []);
  const [done] = await db.sql('select answered_by, closed_at from service_calls where id = $1', [id]);
  assert.equal(done.answered_by, a.staff.WAITER);
  assert.ok(done.closed_at);

  // A guest can take a call back, but only one from their own table; and cannot flood the staff.
  calls = await db.call('anon', 'call_waiter', a.slug, a.token, 'BILL');
  assert.equal((await db.call('anon', 'cancel_qr_call', b.slug, b.token, calls[0].id)).length, 0);
  assert.equal((await db.call('anon', 'get_qr_calls', a.slug, a.token)).length, 1);
  assert.deepEqual(await db.call('anon', 'cancel_qr_call', a.slug, a.token, calls[0].id), []);
  for (let i = 0; i < 4; i++) {
    const [c] = await db.call('anon', 'call_waiter', a.slug, a.token, 'CUTLERY');
    await db.call('anon', 'cancel_qr_call', a.slug, a.token, c.id);
  }
  await assert.rejects(db.call('anon', 'call_waiter', a.slug, a.token, 'WAITER'), /have been told/);
  await assert.rejects(db.call('anon', 'call_waiter', a.slug, a.token, 'SHOUT'), /Choose/);
  await assert.rejects(db.call('anon', 'call_waiter', a.slug, 'wrong-token', 'WAITER'));

  // Off in Settings, or not in the plan.
  await db.sql('update restaurant_settings set waiter_call_enabled = false where restaurant_id = $1', [b.rid]);
  assert.equal((await db.call('anon', 'get_qr_table', b.slug, b.token)).can_call, false);
  await assert.rejects(db.call('anon', 'call_waiter', b.slug, b.token, 'WAITER'), /not available/);
  await db.sql('update restaurant_settings set waiter_call_enabled = true where restaurant_id = $1', [b.rid]);
  const starter = await createRestaurant(db, 'Chai Point', 'STARTER');
  await assert.rejects(db.call('anon', 'call_waiter', starter.slug, starter.token, 'WAITER'), /not available/);
});
