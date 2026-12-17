import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase is used for exactly two things in RasoiOS (server side only):
 *   1. Postgres  -> one table `rasoios_app_state` (+ one function `rasoios_save_state`)
 *   2. Storage   -> one private bucket `rasoios-backups` (restaurant backup ZIPs)
 *
 * The browser NEVER talks to Supabase. Only the Express API does, using the
 * service-role / secret key. The anon / publishable key is not needed.
 *
 * Env var names are read in the order below so that BOTH a manual setup and the
 * Vercel <-> Supabase integration work without renaming anything.
 */

export const BACKUP_BUCKET = 'rasoios-backups';

export interface SupabaseAdapterConfig {
  isConfigured: boolean;
  url: string | null;
  mode: 'supabase' | 'local-dev-store' | 'ephemeral-tmp';
}

export function isServerless(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

function firstEnv(...names: string[]): string | null {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

function getSupabaseUrl(): string | null {
  const raw = firstEnv('SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL');
  return raw ? raw.replace(/\/+$/, '') : null;
}

function getSupabaseServiceKey(): string | null {
  // SUPABASE_SERVICE_ROLE_KEY = legacy key, SUPABASE_SECRET_KEY = new-style key.
  return firstEnv('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY');
}

export function getSupabaseConfig(): SupabaseAdapterConfig {
  const url = getSupabaseUrl();
  if (url && getSupabaseServiceKey()) {
    return { isConfigured: true, url, mode: 'supabase' };
  }
  return { isConfigured: false, url, mode: isServerless() ? 'ephemeral-tmp' : 'local-dev-store' };
}

let cachedAdminClient: SupabaseClient | null = null;

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedAdminClient) return cachedAdminClient;
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceKey();
  if (!url || !serviceKey) return null;
  cachedAdminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdminClient;
}

export interface SupabaseHealth {
  reachable: boolean;
  /** true when the SQL setup script has not been run (table/function/bucket missing) */
  setupPending: boolean;
  error: string | null;
}

function looksLikeMissingObject(error: { message?: string; code?: string }): boolean {
  const msg = error.message || '';
  return (
    msg.includes('does not exist') ||
    msg.includes('Could not find the table') ||
    msg.includes('Could not find the function') ||
    msg.includes('Bucket not found') ||
    error.code === '42P01' ||
    error.code === '42883' ||
    error.code === 'PGRST202' ||
    error.code === 'PGRST205'
  );
}

export async function checkSupabaseHealth(): Promise<SupabaseHealth> {
  const admin = getSupabaseAdminClient();
  if (!admin) return { reachable: false, setupPending: false, error: null };
  try {
    const { error } = await admin.from('rasoios_app_state').select('id, version').eq('id', 'primary').maybeSingle();
    if (error) {
      const setupPending = looksLikeMissingObject(error);
      return { reachable: !setupPending, setupPending, error: error.message || 'Supabase query failed' };
    }
    const bucket = await admin.storage.getBucket(BACKUP_BUCKET);
    if (bucket.error) {
      return { reachable: true, setupPending: true, error: `Storage bucket "${BACKUP_BUCKET}" missing - run database/supabase_setup.sql` };
    }
    return { reachable: true, setupPending: false, error: null };
  } catch (err) {
    return { reachable: false, setupPending: false, error: err instanceof Error ? err.message : 'Supabase connection error' };
  }
}
