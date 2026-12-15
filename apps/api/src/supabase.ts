import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseAdapterConfig {
  isConfigured: boolean;
  hasAdminAccess: boolean;
  url: string | null;
  mode: 'supabase' | 'local-dev-store' | 'ephemeral-tmp';
}

let cachedPublicClient: SupabaseClient | null = null;
let cachedAdminClient: SupabaseClient | null = null;

function getSupabaseServiceKey(): string | null {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    null
  );
}

function getSupabaseUrl(): string | null {
  const raw = process.env.SUPABASE_URL?.trim();
  return raw ? raw.replace(/\/+$/, '') : null;
}

export function getSupabaseConfig(): SupabaseAdapterConfig {
  const url = getSupabaseUrl();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim() || null;
  const serviceKey = getSupabaseServiceKey();
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

  if (url && serviceKey) {
    return {
      isConfigured: true,
      hasAdminAccess: true,
      url,
      mode: 'supabase',
    };
  }
  if (url && anonKey) {
    return {
      isConfigured: true,
      hasAdminAccess: false,
      url,
      mode: isVercel ? 'ephemeral-tmp' : 'local-dev-store',
    };
  }
  return {
    isConfigured: false,
    hasAdminAccess: false,
    url: null,
    mode: isVercel ? 'ephemeral-tmp' : 'local-dev-store',
  };
}

export function getSupabasePublicClient(): SupabaseClient | null {
  if (cachedPublicClient) return cachedPublicClient;
  const url = getSupabaseUrl();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  cachedPublicClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedPublicClient;
}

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

export async function verifySupabaseJwt(token: string): Promise<{ email: string; sub: string } | null> {
  const client = getSupabasePublicClient();
  if (!client) return null;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user || !data.user.email) return null;
  return { email: data.user.email.toLowerCase(), sub: data.user.id };
}

export async function checkSupabaseHealth(): Promise<{
  reachable: boolean;
  setupPending: boolean;
  error: string | null;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return { reachable: false, setupPending: false, error: null };
  }
  try {
    const { error } = await admin
      .from('rasoios_app_state')
      .select('id, version')
      .eq('id', 'primary')
      .maybeSingle();

    if (error) {
      const msg = error.message || 'Supabase query failed';
      const setupPending =
        msg.includes('does not exist') ||
        msg.includes('Could not find the table') ||
        error.code === '42P01' ||
        error.code === 'PGRST205';
      return { reachable: !setupPending, setupPending, error: msg };
    }
    return { reachable: true, setupPending: false, error: null };
  } catch (err) {
    return {
      reachable: false,
      setupPending: false,
      error: err instanceof Error ? err.message : 'Supabase connection error',
    };
  }
}
