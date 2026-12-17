import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/** A real Postgres running inside Node, with small stand-ins for the parts Supabase normally provides. */
const SUPABASE_STUB = `
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to public;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create schema storage; grant usage on schema storage to public;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, created_at timestamptz default now());
  alter table storage.objects enable row level security; grant all on storage.objects to authenticated, anon, service_role;
  create schema realtime; grant usage on schema realtime to public;
  create table realtime.messages (id bigint generated always as identity, topic text, extension text default 'broadcast', event text, payload jsonb);
  alter table realtime.messages enable row level security; grant select on realtime.messages to authenticated;
  create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql security definer as
    $$ insert into realtime.messages (topic, event, payload) values (topic, event, payload) $$;
`;

export interface TestDb {
  pg: PGlite;
  /** Run as a signed-in user (or 'anon' / 'service_role') with that role's real permissions. */
  as<T = any>(who: string, sql: string, params?: unknown[]): Promise<T[]>;
  /** Call a SQL function and return its value. */
  call<T = any>(who: string, fn: string, ...args: unknown[]): Promise<T>;
  sql<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  addUser(name: string, status?: string): Promise<string>;
}

export async function createTestDb(before = ''): Promise<TestDb> {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUB + before);
  for (const file of fs.readdirSync('supabase/migrations').sort()) {
    await pg.exec(fs.readFileSync(`supabase/migrations/${file}`, 'utf8'));
  }
  const param = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

  const db: TestDb = {
    pg,
    async sql(sql, params = []) {
      return (await pg.query(sql, params.map(param))).rows as any[];
    },
    as(who, sql, params = []) {
      const role = who === 'anon' || who === 'service_role' ? who : 'authenticated';
      return pg.transaction(async (tx) => {
        await tx.query(`select set_config('request.uid', $1, true)`, [role === 'authenticated' ? who : '']);
        await tx.exec(`set local role ${role}`);
        return (await tx.query(sql, params.map(param))).rows as any[];
      });
    },
    async call(who, fn, ...args) {
      const rows = await db.as(who, `select to_jsonb(public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})) as value`, args);
      return rows[0].value;
    },
    async addUser(name, status = 'ACTIVE') {
      const email = `${name.toLowerCase().replace(/\W+/g, '.')}@example.test`;
      const [{ id }] = await db.sql('insert into auth.users (email) values ($1) returning id', [email]);
      await db.sql('insert into profiles (id, email, full_name, status) values ($1, $2, $3, $4)', [id, email, name, status]);
      return id;
    },
  };
  return db;
}

export interface Fixture {
  rid: string;
  slug: string;
  owner: string;
  staff: Record<'MANAGER' | 'CASHIER' | 'WAITER' | 'CHEF', string>;
  category: string;
  item: string;
  table: string;
  token: string;
}

/** A restaurant with one person in each role, one dish (₹200, variant +₹100, add-on ₹25) and one table. */
export async function createRestaurant(db: TestDb, name: string, planCode = 'GROWTH'): Promise<Fixture> {
  const owner = await db.addUser(`${name} Owner`);
  const [plan] = await db.sql('select id from plans where code = $1', [planCode]);
  const rid = await db.call<string>(owner, 'onboard_restaurant', { name, plan_id: plan.id, gstin: '27AABCS1429B1Z5' });
  const staff = {} as Fixture['staff'];
  if (planCode !== 'FREE_BASIC') {
    for (const role of ['MANAGER', 'CASHIER', 'WAITER', 'CHEF'] as const) {
      staff[role] = await db.addUser(`${name} ${role}`);
      await db.sql('insert into memberships (restaurant_id, user_id, role) values ($1, $2, $3)', [rid, staff[role], role]);
    }
  }
  const [cat] = await db.as(owner, `insert into menu_categories (restaurant_id, name) values ($1, 'Mains') returning id`, [rid]);
  const [item] = await db.as(
    owner,
    `insert into menu_items (restaurant_id, category_id, name, price, variants, addons) values ($1, $2, 'Paneer Tikka', 200, $3, $4) returning id`,
    [rid, cat.id, [{ id: 'full', name: 'Full', price_delta: 100 }], [{ id: 'mint', name: 'Mint chutney', price: 25 }]]
  );
  const [area] = await db.sql('select id from dining_areas where restaurant_id = $1', [rid]);
  const [table] = await db.as(owner, `insert into dining_tables (restaurant_id, area_id, number) values ($1, $2, 'T1') returning id, qr_token`, [rid, area.id]);
  const [{ slug }] = await db.sql('select slug from restaurants where id = $1', [rid]);
  return { rid, slug, owner, staff, category: cat.id, item: item.id, table: table.id, token: table.qr_token };
}

let keys = 0;
export const order = (f: Fixture, quantity = 1, extra: object = {}, line: object = {}) => ({
  idempotency_key: `test-key-${++keys}`,
  items: [{ menu_item_id: f.item, quantity, ...line }],
  ...extra,
});
