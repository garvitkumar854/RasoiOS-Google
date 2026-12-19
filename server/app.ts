import crypto from 'node:crypto';
import { z, ZodError } from 'zod';
import type { Permission } from '../shared/rbac.js';
import { registerSchema, staffSchema } from '../shared/schemas.js';
import type { Me } from '../shared/types.js';
import { createBackup, dailyJob, restoreBackup } from './backups.js';
import { verifyLegacyPassword } from './legacyPassword.js';
import { adminClient, ApiError, ok, userClient } from './supabase.js';

/**
 * The whole server. It only does what needs the secret key; everything else goes
 * straight from the browser to Supabase and is protected by Row Level Security.
 */

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// ------------------------------------------------------------------ access

async function getMe(req: Request): Promise<Me> {
  const token = req.headers.get('authorization')?.replace(/^Bearer /i, '');
  if (!token) throw new ApiError('Please sign in.', 401);
  const { data, error } = await userClient(token).rpc('get_me');
  if (error || !data) throw new ApiError('Please sign in again.', 401);
  if (data.profile.status !== 'ACTIVE') throw new ApiError('Your account is not active.', 403);
  return data as Me;
}

/** The caller's workspace, if they hold the permission there and the plan allows changes. */
function requireWorkspace(me: Me, restaurantId: string, permission: Permission, write = true) {
  const ws = me.workspaces.find((w) => w.restaurant_id === restaurantId);
  if (!ws || ws.status !== 'ACTIVE' || !ws.permissions.includes(permission)) throw new ApiError('You do not have permission to do this.', 403);
  if (write && !['TRIALING', 'ACTIVE', 'GRACE'].includes(ws.subscription.state)) throw new ApiError('Your plan has expired, so this workspace is read-only.', 403);
  return ws;
}

async function limit(key: string, max: number, seconds: number) {
  const allowed = ok(await adminClient().rpc('check_rate_limit', { p_key: key, p_max: max, p_seconds: seconds }));
  if (!allowed) throw new ApiError('Too many attempts. Please wait a few minutes and try again.', 429);
}

const ip = (req: Request) => req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';

// ---------------------------------------------------------------- accounts

interface NewUser {
  email: string;
  password: string;
  full_name: string;
  phone: string;
}

async function createUser(u: NewUser, profile: { status: 'PENDING' | 'ACTIVE'; must_change_password?: boolean }): Promise<string> {
  const db = adminClient();
  const { data, error } = await db.auth.admin.createUser({ email: u.email, password: u.password, email_confirm: true });
  if (error) {
    if (error.code === 'email_exists') throw new ApiError('An account with this email already exists. Please sign in.', 409);
    if (error.code === 'weak_password') throw new ApiError('Please choose a stronger password.');
    throw error;
  }
  const { error: profileError } = await db.from('profiles').insert({ id: data.user.id, email: u.email, full_name: u.full_name, phone: u.phone, ...profile });
  if (profileError) {
    await db.auth.admin.deleteUser(data.user.id); // never leave half an account behind
    throw new Error(profileError.message);
  }
  return data.user.id;
}

async function setTemporaryPassword(userId: string): Promise<string> {
  const db = adminClient();
  const password = crypto.randomBytes(9).toString('base64url');
  const { error } = await db.auth.admin.updateUserById(userId, { password });
  if (error) throw error;
  ok(await db.from('profiles').update({ must_change_password: true }).eq('id', userId).select('id'));
  await db.from('legacy_credentials').delete().eq('user_id', userId);
  return password;
}

async function addStaff(req: Request, body: unknown) {
  const me = await getMe(req);
  const input = staffSchema.parse(body);
  requireWorkspace(me, input.restaurant_id, 'staff:manage');
  await limit(`staff:${me.profile.id}`, 40, 3600);
  const db = adminClient();
  // Someone who already has an account keeps their own password and simply gains this workspace.
  const { data: existing } = await db.from('profiles').select('id, status').eq('email', input.email).maybeSingle();
  if (existing && existing.status !== 'ACTIVE') throw new ApiError('This person has an account that is not active yet.', 409);
  const userId = existing?.id ?? (await createUser(input, { status: 'ACTIVE', must_change_password: true }));
  const { error } = await db.from('memberships').insert({ restaurant_id: input.restaurant_id, user_id: userId, role: input.role });
  if (error) {
    if (!existing) await db.auth.admin.deleteUser(userId);
    if (error.code === '23505') throw new ApiError('This person is already on your team.', 409);
    ok({ data: null, error });
  }
  ok(await db.from('audit_logs').insert({ restaurant_id: input.restaurant_id, actor_id: me.profile.id, action: 'STAFF_ADDED', detail: { role: input.role, user: userId } }).select('id'));
  return json({ existing_account: Boolean(existing) }, 201);
}

async function resetStaffPassword(req: Request, body: unknown) {
  const me = await getMe(req);
  const input = z.object({ restaurant_id: z.uuid(), user_id: z.uuid() }).parse(body);
  const ws = requireWorkspace(me, input.restaurant_id, 'staff:manage', false);
  const db = adminClient();
  const memberships = ok(await db.from('memberships').select('restaurant_id, role').eq('user_id', input.user_id));
  const target = memberships.find((m) => m.restaurant_id === input.restaurant_id);
  if (!target) throw new ApiError('Staff member not found.', 404);
  if (target.role === 'OWNER' || (target.role === 'RESTAURANT_ADMIN' && ws.role !== 'OWNER')) throw new ApiError('Only the platform team can reset this password.', 403);
  const { data: isAdmin } = await db.from('platform_admins').select('user_id').eq('user_id', input.user_id).maybeSingle();
  // Resetting a shared account would open the other restaurant too.
  if (memberships.length > 1 || isAdmin) throw new ApiError('This person also works elsewhere on RasoiOS. Contact support to reset their password.', 403);
  const password = await setTemporaryPassword(input.user_id);
  ok(await db.from('audit_logs').insert({ restaurant_id: input.restaurant_id, actor_id: me.profile.id, action: 'PASSWORD_RESET', detail: { user: input.user_id } }).select('id'));
  return json({ password });
}

async function adminResetPassword(req: Request, body: unknown) {
  const me = await getMe(req);
  if (!me.is_admin) throw new ApiError('Platform admin access is required.', 403);
  const { user_id } = z.object({ user_id: z.uuid() }).parse(body);
  const password = await setTemporaryPassword(user_id);
  ok(await adminClient().from('audit_logs').insert({ actor_id: me.profile.id, action: 'PASSWORD_RESET', detail: { user: user_id } }).select('id'));
  return json({ password });
}

/** First sign-in after moving from version 1: checks the old hash once, then hands the password to Supabase Auth. */
async function legacyLogin(req: Request, body: unknown) {
  const input = z.object({ email: z.string().trim().toLowerCase().max(180), password: z.string().min(1).max(128) }).parse(body);
  await limit(`legacy:${ip(req)}`, 20, 900);
  await limit(`legacy:${input.email}`, 8, 900);
  const db = adminClient();
  const { data } = await db.from('profiles').select('id, legacy_credentials(password_hash)').eq('email', input.email).maybeSingle();
  const hash = (data?.legacy_credentials as any)?.password_hash as string | undefined;
  if (!data || !hash || !verifyLegacyPassword(input.password, hash)) throw new ApiError('Incorrect email or password.', 401);
  const { error } = await db.auth.admin.updateUserById(data.id, { password: input.password });
  if (error) {
    if (error.code !== 'weak_password' && input.password.length <= 72) throw error;
    throw new ApiError('Your old password can no longer be used. Ask your restaurant owner or support for a new one.', 409);
  }
  ok(await db.from('legacy_credentials').delete().eq('user_id', data.id).select('user_id'));
  return json({ ready: true });
}

async function register(req: Request, body: unknown) {
  const input = registerSchema.parse(body);
  await limit(`register:${ip(req)}`, 5, 3600);
  await limit('register', 60, 3600);
  await createUser(input, { status: 'PENDING' });
  return json({ created: true }, 201);
}

// ------------------------------------------------------------------ routes

async function publicMenu(url: URL) {
  const slug = url.searchParams.get('slug') ?? '';
  const menu = /^[a-z0-9-]{1,60}$/.test(slug) ? ok(await adminClient().rpc('get_public_menu', { p_slug: slug })) : null;
  if (!menu) return json({ error: 'This menu is not available.' }, 404);
  // Vercel's CDN answers most guests from this copy. Prices and stock are checked again when an order is placed.
  return json(menu, 200, { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' });
}

async function health() {
  const { error } = await adminClient().from('platform_settings').select('id').single();
  return json({ ok: !error, database: error ? 'Check the Supabase keys and that all four SQL files were run.' : 'connected' }, error ? 503 : 200);
}

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  // Vercel sends every /api/* request to one function and passes the original path along.
  const path = `/${(url.searchParams.get('__path') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '')}`;
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : undefined;

  switch (`${req.method} ${path}`) {
    case 'GET /health':
      return health();
    case 'GET /menu':
      return publicMenu(url);
    case 'POST /register':
      return register(req, body);
    case 'POST /legacy-login':
      return legacyLogin(req, body);
    case 'POST /staff':
      return addStaff(req, body);
    case 'POST /staff/reset-password':
      return resetStaffPassword(req, body);
    case 'POST /admin/reset-password':
      return adminResetPassword(req, body);
    case 'POST /backups': {
      const me = await getMe(req);
      const { restaurant_id } = z.object({ restaurant_id: z.uuid() }).parse(body);
      // Still allowed after a plan expires: the data belongs to the restaurant.
      const ws = requireWorkspace(me, restaurant_id, 'backups:manage', false);
      if (!ws.subscription.features.includes('backups')) throw new ApiError('Your plan does not include backups.', 403);
      await limit(`backup:${restaurant_id}`, 6, 3600);
      return json(await createBackup(restaurant_id, 'MANUAL', me.profile.id), 201);
    }
    case 'POST /backups/restore': {
      const me = await getMe(req);
      const input = z.object({ restaurant_id: z.uuid(), path: z.string().max(200), confirm: z.boolean() }).parse(body);
      requireWorkspace(me, input.restaurant_id, 'backups:manage');
      await limit(`restore:${input.restaurant_id}`, 12, 3600);
      return json(await restoreBackup(input.restaurant_id, input.path, input.confirm, me.profile.id));
    }
    case 'GET /cron/daily': {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) throw new ApiError('Not allowed.', 401);
      return json(await dailyJob());
    }
    default:
      return json({ error: 'Not found.' }, 404);
  }
}

export async function handle(req: Request): Promise<Response> {
  try {
    return await route(req);
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.message }, err.status);
    if (err instanceof ZodError) return json({ error: err.issues[0]?.message ?? 'Please check the form.' }, 400);
    console.error('[api]', req.method, new URL(req.url, 'http://localhost').pathname, err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}
