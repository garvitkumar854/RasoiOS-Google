import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { verifyLegacyPassword } from '../server/legacyPassword';
import { toId, totals, transformV1 } from '../scripts/v1-transform';
import { createTestDb } from './db';

/** Real version 1 demo data: two restaurants, orders, bills, a split payment and an embedded logo. */
const v1 = JSON.parse(fs.readFileSync('tests/fixtures/v1-state.json', 'utf8'));

test('version 1 data arrives complete, and can be imported twice', async () => {
  const db = await createTestDb();
  const m = transformV1(v1);
  const insert = async (table: string, row: Record<string, unknown>) => {
    const keys = Object.keys(row);
    await db.sql(`insert into ${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
  };
  for (const u of m.users) {
    await db.sql('insert into auth.users (id, email) values ($1, $2)', [u.id, u.email]);
    await insert('profiles', { id: u.id, email: u.email, full_name: u.full_name, phone: u.phone, status: 'ACTIVE' });
  }
  for (const r of m.restaurants) await insert('restaurants', r);
  for (const s of m.settings) await insert('restaurant_settings', s);
  for (const x of m.memberships) await insert('memberships', x);
  for (const { plan_code, requested_plan_code, ...s } of m.subscriptions) {
    const [plan] = await db.sql('select id from plans where code = $1', [plan_code]);
    await insert('subscriptions', { ...s, plan_id: plan.id });
  }
  for (const t of m.trialClaims) await insert('trial_claims', t);

  for (let run = 0; run < 2; run++) {
    for (const r of m.restaurants) {
      await db.call('service_role', 'import_restaurant', r.id, m.data[r.id]);
      assert.deepEqual(totals(await db.call('service_role', 'export_restaurant', r.id)), totals(m.data[r.id]), r.name);
    }
  }

  const spice = m.restaurants.find((r) => r.slug === 'spice-courtyard')!;
  const before = v1.bills.filter((b: any) => b.restaurantId === 'rest-spice-courtyard').reduce((a: number, b: any) => a + Number(b.totalPayableInr), 0);
  assert.equal(totals(m.data[spice.id]).billed, Math.round(before * 100) / 100);

  // A QR code printed for version 1 still opens, and the next order continues the numbering.
  const token = v1.qrTokens.find((q: any) => q.restaurantId === 'rest-spice-courtyard' && q.isActive).token;
  const item = m.data[spice.id].menu_items.find((i) => i.in_stock && i.is_available)!;
  const placed = await db.call('anon', 'place_qr_order', 'spice-courtyard', token, { idempotency_key: 'after-move', items: [{ menu_item_id: item.id, quantity: 1 }] });
  const highest = Math.max(...v1.orders.filter((o: any) => o.restaurantId === 'rest-spice-courtyard').map((o: any) => Number(o.orderNumber.split('-')[1])));
  assert.equal(placed.order_number, `SP-${highest + 1}`);

  const owner = m.users.find((u) => u.email === 'owner@spicecourtyard.in')!;
  const me = await db.call(owner.id, 'get_me');
  assert.deepEqual([me.workspaces[0].role, me.trial_available], ['OWNER', false]);
});

test('old passwords are accepted once, wrong ones are not', () => {
  const hash = v1.users.find((u: any) => u.normalizedEmail === 'owner@spicecourtyard.in').passwordHash;
  assert.equal(verifyLegacyPassword('DemoPass@2026', hash), true);
  assert.equal(verifyLegacyPassword('DemoPass@2027', hash), false);
  assert.equal(verifyLegacyPassword('', 'broken'), false);
});

test('overdue restaurants are not locked out, images become files, ids are stable', () => {
  const copy = structuredClone(v1);
  copy.subscriptions[0] = { ...copy.subscriptions[0], status: 'PAST_DUE', renewsAt: '2026-01-01T00:00:00Z' };
  const now = Date.parse('2026-12-17T00:00:00Z');
  const m = transformV1(copy, now);
  assert.equal(m.subscriptions[0].ends_at, '2026-12-24T00:00:00.000Z');
  assert.ok(m.subscriptions[0].requested_plan_code && m.notes.some((n) => n.includes('7 days')));
  assert.equal(m.images[0].path, `${toId('rest-spice-courtyard')}/brand/logo-v1.png`);
  assert.equal(JSON.stringify(m).includes('data:image'), false);
  assert.equal(toId('abc'), toId('abc'));
  assert.match(toId('abc'), /^[0-9a-f-]{36}$/);
});
