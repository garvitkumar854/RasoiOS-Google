import { createClient, SupabaseClient } from '@supabase/supabase-js';

/** First environment variable that is set. Covers both a manual setup and the Vercel-Supabase integration. */
function env(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`Missing environment variable: ${names[0]}`);
}

const url = () => env('VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL').replace(/\/+$/, '');
const options = { auth: { persistSession: false, autoRefreshToken: false } };

let admin: SupabaseClient | null = null;

/** Full access, bypasses Row Level Security. Server only: never import this from src/. */
export function adminClient(): SupabaseClient {
  admin ??= createClient(url(), env('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'), options);
  return admin;
}

/** Acts with the caller's own permissions. */
export function userClient(token: string): SupabaseClient {
  const key = env('VITE_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
  return createClient(url(), key, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } });
}

export class ApiError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** Unwraps a Supabase response. Messages we raise on purpose (P0001) are safe to show; anything else is logged only. */
export function ok<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) {
    if (res.error.code === 'P0001') throw new ApiError(res.error.message);
    throw new Error(`${res.error.code ?? ''} ${res.error.message}`);
  }
  return res.data as NonNullable<T>;
}
