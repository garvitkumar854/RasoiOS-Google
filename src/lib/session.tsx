import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import type { Feature } from '../../shared/plans';
import type { Permission } from '../../shared/rbac';
import type { Me, Workspace } from '../../shared/types';
import { api, rpc, supabase } from './supabase';

interface Session {
  loading: boolean;
  error: Error | null;
  me: Me | null;
  workspace: Workspace | null;
  switchTo: (restaurantId: string) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Context = createContext<Session | null>(null);
const LAST = 'rasoios-workspace';

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [chosen, setChosen] = useState(() => localStorage.getItem(LAST));

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const query = useQuery({ queryKey: ['me', userId], queryFn: () => rpc<Me | null>('get_me'), enabled: Boolean(userId), staleTime: 5 * 60_000 });
  const me = userId ? (query.data ?? null) : null;

  const value = useMemo<Session>(
    () => ({
      loading: userId === undefined || (Boolean(userId) && query.isPending),
      error: query.error,
      me,
      workspace: me?.workspaces.find((w) => w.restaurant_id === chosen) ?? me?.workspaces[0] ?? null,
      switchTo: (id) => {
        localStorage.setItem(LAST, id);
        setChosen(id);
      },
      refresh: async () => {
        await client.invalidateQueries({ queryKey: ['me'] });
      },
      signOut: async () => {
        await supabase.auth.signOut({ scope: 'local' });
        client.clear();
      },
    }),
    [userId, query.isPending, query.error, me, chosen, client]
  );
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useSession needs SessionProvider');
  return ctx;
}

/** For screens inside /app, where a workspace is always open. */
export function useWorkspace() {
  const { workspace } = useSession();
  if (!workspace) throw new Error('No workspace is open');
  const { state } = workspace.subscription;
  return {
    ...workspace,
    rid: workspace.restaurant_id,
    can: (p: Permission) => workspace.permissions.includes(p),
    /** Whether the plan includes a feature. */
    has: (f: Feature) => workspace.subscription.features.includes(f),
    readOnly: state === 'EXPIRED' || state === 'CANCELLED',
  };
}

export async function signIn(email: string, password: string) {
  const first = await supabase.auth.signInWithPassword({ email, password });
  if (!first.error) return;
  if (first.error.code !== 'invalid_credentials') {
    throw new Error(first.error.status === 429 ? 'Too many attempts. Please wait a few minutes.' : 'Could not sign in. Check your internet and try again.');
  }
  // Accounts from version 1 move to Supabase Auth on their first sign-in, with the same password.
  await api('/legacy-login', { email, password });
  const second = await supabase.auth.signInWithPassword({ email, password });
  if (second.error) throw new Error('Incorrect email or password.');
}
