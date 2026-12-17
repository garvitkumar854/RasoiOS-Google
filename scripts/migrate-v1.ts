/**
 * Copies version 1 data (the single rasoios_app_state row) into the version 2 tables.
 * The old row is only read, never changed.
 *
 *   npm run migrate:v1 -- --dry-run    shows what would happen, writes nothing
 *   npm run migrate:v1                 does it; safe to run again
 *
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { adminClient, ok } from '../server/supabase.js';
import { totals, transformV1 } from './v1-transform.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const dryRun = process.argv.includes('--dry-run');
const force = process.argv.includes('--force');
const db = adminClient();

async function upsert(table: string, rows: object[], onConflict: string) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  console.log(`  ${table}: ${rows.length}`);
}

async function main() {
  const { data: row, error } = await db.from('rasoios_app_state').select('state_json, version').eq('id', 'primary').maybeSingle();
  if (error) throw new Error(`Cannot read the version 1 data: ${error.message}`);
  if (!row) throw new Error('No version 1 data found (rasoios_app_state is empty).');
  const m = transformV1(row.state_json);

  console.log(`\nVersion 1 data (save number ${row.version})`);
  console.table(Object.fromEntries(m.restaurants.map((r) => [r.name, totals(m.data[r.id])])));
  console.log(`People: ${m.users.length}   Images: ${m.images.length}`);
  m.notes.forEach((n) => console.log(`  ! ${n}`));
  if (dryRun) return console.log('\nDry run: nothing was written.');

  // Running again must not wipe orders taken on version 2 since the first run.
  if (!force) {
    for (const r of m.restaurants) {
      const known = new Set(m.data[r.id].orders.map((o) => o.id));
      const { data } = await db.from('orders').select('id').eq('restaurant_id', r.id).order('created_at', { ascending: false }).limit(50);
      if (data?.some((o) => !known.has(o.id))) {
        throw new Error(`${r.name} already has version 2 orders. Running again would remove them. Add --force only if that is what you want.`);
      }
    }
  }

  console.log('\nPeople');
  const profileIds = new Map<string, string>();
  for (const u of m.users) {
    const { data: existing } = await db.from('profiles').select('id').eq('email', u.email).maybeSingle();
    if (existing) {
      profileIds.set(u.id, existing.id);
      continue;
    }
    const { data, error: createError } = await db.auth.admin.createUser({ id: u.id, email: u.email, email_confirm: true, password: crypto.randomBytes(24).toString('base64url') });
    if (createError) throw new Error(`Account ${u.email}: ${createError.message}`);
    const id = data.user.id;
    profileIds.set(u.id, id);
    ok(await db.from('profiles').insert({ id, email: u.email, full_name: u.full_name, phone: u.phone, status: 'ACTIVE', created_at: u.created_at }).select('id'));
    ok(await db.from('legacy_credentials').insert({ user_id: id, password_hash: u.password_hash }).select('user_id'));
  }
  console.log(`  accounts: ${m.users.length} (they keep their current passwords)`);

  console.log('Platform');
  await upsert('plans', m.plans, 'code');
  const planId = new Map(ok(await db.from('plans').select('id, code')).map((p) => [p.code, p.id]));
  ok(await db.from('platform_settings').update(m.platform).eq('id', true).select('id'));
  await upsert('trial_claims', m.trialClaims, 'email_hash');
  await upsert('support_requests', m.support, 'id');

  console.log('Images');
  for (const img of m.images) {
    const body = Buffer.from(img.base64, 'base64');
    const paths = img.path.includes('/menu/') ? [img.path, img.path.replace(/(\.\w+)$/, '_t$1')] : [img.path];
    for (const path of paths) {
      const { error: uploadError } = await db.storage.from('media').upload(path, body, { contentType: img.mime, upsert: true, cacheControl: '31536000' });
      if (uploadError) throw new Error(`Image ${path}: ${uploadError.message}`);
    }
  }
  console.log(`  uploaded: ${m.images.length}`);

  console.log('Restaurants');
  await upsert('restaurants', m.restaurants, 'id');
  await upsert('restaurant_settings', m.settings, 'restaurant_id');
  const have = new Set(ok(await db.from('memberships').select('id').limit(1000)).map((x) => x.id));
  await upsert('memberships', m.memberships.filter((x) => !have.has(x.id)).map((x) => ({ ...x, user_id: profileIds.get(x.user_id) })), 'id');
  await upsert('subscriptions', m.subscriptions.map(({ plan_code, requested_plan_code, ...s }) => ({
    ...s, plan_id: planId.get(plan_code), requested_plan_id: requested_plan_code ? planId.get(requested_plan_code) : null,
  })), 'restaurant_id');
  await upsert('subscription_events', m.events, 'id');
  await upsert('saas_payments', m.saasPayments, 'id');

  console.log('Menus, orders and bills');
  let problems = 0;
  for (const r of m.restaurants) {
    const payload = {
      ...m.data[r.id],
      payments: m.data[r.id].payments.map((p) => ({ ...p, verified_by: p.verified_by && profileIds.get(p.verified_by) })),
    };
    const { error: importError } = await db.rpc('import_restaurant', { p_rid: r.id, p: payload });
    if (importError) throw new Error(`${r.name}: ${importError.message}`);
    const before = JSON.stringify(totals(m.data[r.id]));
    const after = JSON.stringify(totals(ok(await db.rpc('export_restaurant', { p_rid: r.id })) as any));
    if (before !== after) problems++;
    console.log(`  ${before === after ? 'OK      ' : 'MISMATCH'} ${r.name}${before === after ? '' : `\n    v1 ${before}\n    v2 ${after}`}`);
  }
  if (problems) throw new Error(`${problems} restaurant(s) do not match. Do not go live yet.`);
  console.log('\nDone. Every count and money total matches version 1.');
}

main().catch((err) => {
  console.error(`\nStopped: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
});
