/**
 * Creates the platform admin for /admin, or gives an existing account admin access.
 *
 *   npm run admin:create -- you@example.com
 *
 * It asks for a password. If the email already has an approved account, its password is replaced.
 * An account that was never approved could belong to anyone, so it is deleted and made again.
 */
import fs from 'node:fs';
import readline from 'node:readline/promises';
import { adminClient, ok } from '../server/supabase.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email?.includes('@')) throw new Error('Usage: npm run admin:create -- you@example.com');
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  const password = await ask.question('Choose a password (at least 10 characters): ');
  ask.close();
  if (password.length < 10) throw new Error('The password is too short.');

  const db = adminClient();
  const { data: existing } = await db.from('profiles').select('id, status').eq('email', email).maybeSingle();
  let id = existing?.id as string | undefined;
  if (existing?.status === 'PENDING') {
    const { error } = await db.auth.admin.deleteUser(existing.id);
    if (error) throw error;
    id = undefined;
  }
  if (id) {
    const { error } = await db.auth.admin.updateUserById(id, { password });
    if (error) throw error;
    ok(await db.from('profiles').update({ status: 'ACTIVE', must_change_password: false }).eq('id', id).select('id'));
    ok(await db.from('legacy_credentials').delete().eq('user_id', id).select('user_id'));
  } else {
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    id = data.user.id;
    ok(await db.from('profiles').insert({ id, email, full_name: 'Platform Admin', status: 'ACTIVE' }).select('id'));
  }
  ok(await db.from('platform_admins').upsert({ user_id: id }).select('user_id'));
  console.log(`\n${email} can now sign in and open /admin.`);
}

main().catch((err) => {
  console.error(`\nStopped: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
});
