import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export const isConfigured = Boolean(url && key);

/** Uses the public key. What it may read or change is decided by Row Level Security in the database. */
export const supabase = createClient(url || 'http://localhost', key || 'missing', { auth: { storageKey: 'rasoios-auth' } });

/** Turns a database or network error into a sentence people can act on. */
export function friendly(error: { message?: string; code?: string } | null | undefined): string {
  const message = error?.message ?? '';
  switch (error?.code) {
    case 'P0001':
      return message; // written for users in our SQL functions
    case '42501':
      return message.includes('row-level security') || message.startsWith('permission denied') ? 'You do not have permission to do this, or your plan has expired.' : message;
    case '23505':
      return 'That name, number or code is already in use.';
    case '23503':
      return 'This is still being used elsewhere, so it cannot be removed.';
    case '23514':
    case '22P02':
    case '22003':
      return 'One of the values is not valid. Please check the form.';
  }
  if (/fetch|network/i.test(message)) return 'No connection. Check your internet and try again.';
  return 'Something went wrong. Please try again.';
}

/** Returns the data, or throws an Error with a friendly message. */
export async function run<T>(query: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(friendly(error));
  return data as T;
}

export const rpc = <T>(fn: string, args: object = {}) => run<T>(supabase.rpc(fn, args));

/** Calls our own server for the few things that need the secret key. */
export async function api<T>(path: string, body: object): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(data.session && { Authorization: `Bearer ${data.session.access_token}` }) },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error('No connection. Check your internet and try again.');
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error ?? 'Something went wrong. Please try again.');
  return result as T;
}
