import 'dotenv/config';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const adminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
const adminPasscode = process.env.SUPER_ADMIN_PASSCODE;
const resetConfirmation = process.argv
  .find((arg) => arg.startsWith('--confirm-reset='))
  ?.slice('--confirm-reset='.length);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!supabaseUrl || !serviceKey) {
  fail('Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY).');
}

const parsedUrl = new URL(supabaseUrl);
const hostProjectRef = parsedUrl.hostname.endsWith('.supabase.co')
  ? parsedUrl.hostname.slice(0, -'.supabase.co'.length)
  : null;

if (!hostProjectRef) {
  fail('Could not determine the Supabase project ref from SUPABASE_URL.');
}
let confirmedProjectRef = resetConfirmation;
if (resetConfirmation?.startsWith('https://') || resetConfirmation?.startsWith('http://')) {
  try {
    const confirmationUrl = new URL(resetConfirmation);
    if (confirmationUrl.pathname !== '/' || confirmationUrl.search || confirmationUrl.hash) {
      fail('Pass the Supabase project URL only, without a path, query, or fragment.');
    }
    confirmedProjectRef = confirmationUrl.hostname.endsWith('.supabase.co')
      ? confirmationUrl.hostname.slice(0, -'.supabase.co'.length)
      : '';
  } catch {
    fail('The --confirm-reset URL is invalid.');
  }
}
if (!confirmedProjectRef || confirmedProjectRef !== hostProjectRef) {
  fail(`Reset not run. Pass either --confirm-reset=${hostProjectRef} or --confirm-reset=${supabaseUrl}.`);
}
if (Boolean(adminEmail) !== Boolean(adminPasscode)) {
  fail('Set both SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSCODE, or unset both to preserve the existing platform admin.');
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function makeConfiguredAdmin(email, passcode, existingUser) {
  const now = new Date().toISOString();
  return {
    id: existingUser?.id || crypto.randomUUID(),
    normalizedEmail: email,
    name: existingUser?.name || 'Platform Super Admin',
    mobile: existingUser?.mobile || '',
    passwordHash: hashPassword(passcode),
    emailVerifiedAt: existingUser?.emailVerifiedAt || now,
    verificationToken: null,
    resetToken: null,
    resetTokenExpiresAt: null,
    isPlatformAdmin: true,
    createdAt: existingUser?.createdAt || now,
  };
}

async function listAllObjects(prefix = '') {
  const found = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await supabase.storage
      .from('rasoios-backups')
      .list(prefix, { limit, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`Could not list backup objects: ${error.message}`);
    for (const item of data || []) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) found.push(...(await listAllObjects(itemPath)));
      else found.push(itemPath);
    }
    if (!data || data.length < limit) break;
  }
  return found;
}

console.log(`Connecting to Supabase project ${hostProjectRef}...`);

const { data: stored, error: readError } = await supabase
  .from('rasoios_app_state')
  .select('state_json, version')
  .eq('id', 'primary')
  .maybeSingle();

if (readError) fail(`Could not read current app state: ${readError.message}`);
if (!stored?.state_json || typeof stored.state_json !== 'object') {
  fail('No valid rasoios_app_state row was found. No reset was performed.');
}

const currentState = stored.state_json;
let platformAdmin;
if (adminEmail && adminPasscode) {
  const existing = (currentState.users || []).find((user) => user.normalizedEmail === adminEmail);
  platformAdmin = makeConfiguredAdmin(adminEmail, adminPasscode, existing);
} else {
  const admins = (currentState.users || []).filter((user) => user.isPlatformAdmin);
  if (admins.length !== 1) {
    fail(`Expected exactly one stored platform admin when SUPER_ADMIN_* are unset; found ${admins.length}. No reset was performed.`);
  }
  if (!currentState.superAdminClaimedHash) {
    fail('The stored Super Admin has no claim hash. Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSCODE to preserve/recreate the admin safely.');
  }
  platformAdmin = admins[0];
}

// Collect object paths before changing state. If enumeration fails, nothing is deleted.
const objectPaths = await listAllObjects();
const resetState = structuredClone(currentState);
for (const [key, value] of Object.entries(resetState)) {
  if (Array.isArray(value) && key !== 'users' && key !== 'plans') resetState[key] = [];
}
resetState.users = [platformAdmin];
resetState.plans = Array.isArray(currentState.plans) ? currentState.plans : [];
resetState.platformSettings = currentState.platformSettings;
resetState.superAdminClaimedHash = currentState.superAdminClaimedHash || null;
delete resetState.backupBlobs;

const { data: nextVersion, error: saveError } = await supabase.rpc('rasoios_save_state', {
  p_id: 'primary',
  p_expected_version: Number(stored.version),
  p_state: resetState,
});

if (saveError) fail(`Could not reset app data: ${saveError.message}`);
if (Number(nextVersion) < 0) {
  fail('The app data changed during the reset. No stale state was written; stop app traffic and retry.');
}

let deletedObjects = 0;
for (let offset = 0; offset < objectPaths.length; offset += 100) {
  const batch = objectPaths.slice(offset, offset + 100);
  const { error } = await supabase.storage.from('rasoios-backups').remove(batch);
  if (error) {
    fail(`Database reset completed, but Storage cleanup failed after ${deletedObjects} objects: ${error.message}. Retry Storage cleanup.`);
  }
  deletedObjects += batch.length;
}

console.log('Reset complete.');
console.log(`Preserved platform admin: ${platformAdmin.normalizedEmail}`);
console.log(`Preserved platform plans: ${resetState.plans.length}`);
console.log(`Removed tenant/demo records; deleted ${deletedObjects} backup objects.`);
console.log('All sessions were cleared. Sign in to Super Admin again.');
