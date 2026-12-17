import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, X } from 'lucide-react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import type { AdminOverview, AdminRestaurant } from '../../../shared/types';
import { Stat } from '../../components/charts';
import { Logo } from '../../components/Logo';
import { Badge, Button, buttonClass, Confirm, Loaded, PageHeader, Section } from '../../components/ui';
import { useAction, usePlatform } from '../../lib/data';
import { ago, bytes, cn, daysUntil, formatDate, inr } from '../../lib/format';
import { useSession } from '../../lib/session';
import { rpc } from '../../lib/supabase';
import Accounts from './Accounts';
import Plans from './Plans';
import Platform from './Platform';
import Restaurants from './Restaurants';
import Support from './Support';

export const useOverview = () => useQuery({ queryKey: ['admin'], refetchOnWindowFocus: true, queryFn: () => rpc<AdminOverview>('admin_overview') });

const PAGES = [
  { to: '/admin', label: 'Overview' },
  { to: '/admin/restaurants', label: 'Restaurants' },
  { to: '/admin/accounts', label: 'Accounts' },
  { to: '/admin/plans', label: 'Plans' },
  { to: '/admin/support', label: 'Support' },
  { to: '/admin/platform', label: 'Platform' },
];

export default function Admin() {
  const { me, signOut } = useSession();
  if (!me?.is_admin) return <Navigate to="/app" replace />;
  return (
    <div>
      <header className="sticky top-0 z-30 border-b bg-surface">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 pt-3 sm:px-6">
          <Logo /> <Badge tone="brand">Admin</Badge>
          <div className="ml-auto flex gap-2">
            {me.workspaces.length > 0 && <Link to="/app" className={buttonClass('ghost', 'sm')}><ArrowLeft /> Workspace</Link>}
            <Button size="sm" variant="ghost" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </div>
        <nav aria-label="Admin" className="no-scrollbar mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4 sm:px-6">
          {PAGES.map((p) => (
            <NavLink key={p.to} end to={p.to} className="border-b-2 border-transparent py-3 text-sm font-medium whitespace-nowrap text-soft hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-ink">
              {p.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl p-4 pb-16 sm:p-6">
        <Routes>
          <Route index element={<Overview />} />
          <Route path="restaurants" element={<Restaurants />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="plans" element={<Plans />} />
          <Route path="support" element={<Support />} />
          <Route path="platform" element={<Platform />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  );
}

const MB = 1024 * 1024;

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-soft tabular-nums">{bytes(used)} of {bytes(limit)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-sunken" role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn('h-full rounded-full', pct >= 85 ? 'bg-bad' : pct >= 70 ? 'bg-warn' : 'bg-good')} style={{ width: `${Math.max(1, pct)}%` }} />
      </div>
      {pct >= 70 && <p className="mt-1 text-xs text-bad">Time to upgrade Supabase. See docs/OPERATIONS.md.</p>}
    </div>
  );
}

function Overview() {
  const query = useOverview();
  const quietDays = usePlatform().data?.inactivity_days ?? 21;
  const decide = useAction((a: { id: string; status: 'ACTIVE' | 'DISABLED' }) => rpc('admin_set_user_status', { p_user_id: a.id, p_status: a.status }), { refresh: ['admin', 'accounts'], success: 'Done' });
  return (
    <>
      <PageHeader title="Overview" />
      <Loaded query={query}>
        {(d) => {
          const live = d.restaurants.filter((r) => r.status === 'ACTIVE');
          const paying = live.filter((r) => !r.is_free && ['ACTIVE', 'GRACE'].includes(r.state));
          const ending = live.filter((r) => r.ends_at && !['EXPIRED', 'CANCELLED'].includes(r.state) && daysUntil(r.ends_at) <= 7).sort((a, b) => a.ends_at!.localeCompare(b.ends_at!));
          const asked = d.restaurants.filter((r) => r.requested_plan_id);
          const quiet = live.filter((r) => Date.now() - Date.parse(r.last_active_at) > quietDays * 86_400_000);
          const late = !d.last_job_run || Date.now() - Date.parse(d.last_job_run) > 2 * 86_400_000;
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Monthly income" value={inr(d.mrr)} note={`${paying.length} paying`} />
                <Stat label="Received in 30 days" value={inr(d.collected_30d)} />
                <Stat label="Restaurants" value={d.restaurants.length} note={`${live.filter((r) => r.state === 'TRIALING').length} on a free trial`} />
                <Stat label="Open support messages" value={d.open_support} />
              </div>
              <Section title="Waiting for approval" hint="New owners cannot do anything until you approve them.">
                {d.pending_users.length ? (
                  <ul className="-my-2 divide-y">
                    {d.pending_users.map((u) => (
                      <li key={u.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                        <div className="min-w-48 flex-1">
                          <p className="font-medium">{u.full_name}</p>
                          <p className="break-words text-soft">{u.email} · {u.phone} · {ago(u.created_at)}</p>
                        </div>
                        <Confirm title={`Reject ${u.full_name}?`} action="Reject" onConfirm={() => decide.mutateAsync({ id: u.id, status: 'DISABLED' })} trigger={<Button size="sm" variant="secondary"><X /> Reject</Button>}>
                          They will not be able to use RasoiOS. You can undo this on the Accounts page.
                        </Confirm>
                        <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: u.id, status: 'ACTIVE' })}><Check /> Approve</Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-soft">Nobody is waiting.</p>
                )}
              </Section>
              <div className="grid gap-5 lg:grid-cols-3">
                <Todo title="Plan requests" empty="No open requests." rows={asked} note={(r) => `Asked ${ago(r.requested_at!)}`} />
                <Todo title="Ending within 7 days" empty="None this week." rows={ending} note={(r) => `${r.state === 'TRIALING' ? 'Trial' : r.plan_name} until ${formatDate(r.ends_at!)}`} />
                <Todo title={`Not used for ${quietDays} days`} empty="Everyone is active." rows={quiet} note={(r) => `Last active ${ago(r.last_active_at)}`} />
              </div>
              <Section title="Free plan limits" hint="Data transfer and live connections are shown only in the Supabase dashboard.">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Usage label="Database" used={d.database_bytes} limit={500 * MB} />
                  <Usage label="Images and backups" used={d.storage_bytes} limit={1024 * MB} />
                </div>
                <p className={cn('mt-4 text-sm', late ? 'text-bad' : 'text-soft')}>
                  Nightly job: {d.last_job_run ? `last ran ${ago(d.last_job_run)}.` : 'has not run yet.'}
                  {late && ' It should run every night. Check CRON_SECRET in Vercel.'}
                </p>
              </Section>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}

const Todo = ({ title, empty, rows, note }: { title: string; empty: string; rows: AdminRestaurant[]; note: (r: AdminRestaurant) => string }) => (
  <Section title={title}>
    {rows.length ? (
      <ul className="-my-2 divide-y text-sm">
        {rows.slice(0, 8).map((r) => (
          <li key={r.id}>
            <Link to={`/admin/restaurants?open=${r.id}`} className="block py-2.5 hover:text-brand">
              <span className="font-medium">{r.name}</span>
              <span className="block text-soft">{note(r)}</span>
            </Link>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-soft">{empty}</p>
    )}
  </Section>
);
