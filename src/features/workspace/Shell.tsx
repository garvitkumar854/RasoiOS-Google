import { Bell, Building2, ChevronsUpDown, LogOut, Menu as MenuIcon, Moon, Plus, Search, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { lazy, ReactNode, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useNavigate } from 'react-router';
import { ROLE_LABELS } from '../../../shared/rbac';
import type { Notification } from '../../../shared/types';
import { Avatar, Button, buttonClass, Dialog, Empty, IconButton, Menu, Notice, SkeletonRows } from '../../components/ui';
import { cn, daysUntil, formatDate } from '../../lib/format';
import { LiveOrders, useLive } from '../../lib/live';
import { useSession, useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';
import { useTheme } from '../../lib/theme';
import { CommandMenu } from './CommandMenu';
import { NAV, NavItem, PHONE_TABS } from './nav';

const SCREENS: Record<string, ReturnType<typeof lazy>> = {
  dashboard: lazy(() => import('./Dashboard')),
  orders: lazy(() => import('./Orders')),
  'new-order': lazy(() => import('./TakeOrder')),
  kitchen: lazy(() => import('./Kitchen')),
  tables: lazy(() => import('./Tables')),
  menu: lazy(() => import('./MenuEditor')),
  offers: lazy(() => import('./Offers')),
  billing: lazy(() => import('./Billing')),
  reports: lazy(() => import('./Reports')),
  customers: lazy(() => import('./Customers')),
  staff: lazy(() => import('./Staff')),
  settings: lazy(() => import('./Settings')),
  backups: lazy(() => import('./Backups')),
  subscription: lazy(() => import('./Subscription')),
  notifications: lazy(() => import('./Notifications')),
};
const Profile = lazy(() => import('./Profile'));

export function useNotifications() {
  const { rid, can } = useWorkspace();
  return useQuery({
    queryKey: ['notifications', rid],
    enabled: can('dashboard:read'),
    staleTime: 10 * 60_000,
    queryFn: () => run<Notification[]>(supabase.from('notifications').select('*').eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(30)),
  });
}

/** Trial countdown, grace period, expiry and suspension, shown on every screen. */
function PlanBanner() {
  const { subscription: s, can, readOnly } = useWorkspace();
  const action = can('subscription:manage') && (
    <Link to="/app/subscription" className="font-semibold underline underline-offset-4">
      {s.requested_plan_id ? 'See payment details' : 'Choose a plan'}
    </Link>
  );
  if (readOnly) return <Banner tone="bad" action={action}>Your plan has ended, so this workspace is read-only. Nothing has been deleted.</Banner>;
  if (s.state === 'GRACE') return <Banner tone="bad" action={action}>Your plan ended on {formatDate(s.ends_at!)}. Renew now to keep taking orders.</Banner>;
  const left = s.ends_at ? daysUntil(s.ends_at) : 99;
  if (left <= 7 && can('dashboard:read'))
    return (
      <Banner tone="warn" action={action}>
        Your {s.state === 'TRIALING' ? 'free trial' : s.plan_name + ' plan'} ends in {left <= 1 ? 'less than a day' : `${left} days`}.
      </Banner>
    );
  return null;
}

const Banner = ({ tone, action, children }: { tone: 'warn' | 'bad'; action?: ReactNode; children: ReactNode }) => (
  <div className="mb-5">
    <Notice tone={tone} action={action}>{children}</Notice>
  </div>
);

const navLink = 'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-soft transition-colors hover:bg-sunken hover:text-ink aria-[current=page]:bg-brand-tint aria-[current=page]:text-brand [&_svg]:size-[18px]';

function NavList({ items, onGo }: { items: NavItem[]; onGo?: () => void }) {
  const { orders } = useLive();
  const fresh = orders?.filter((o) => o.status === 'PENDING').length;
  return (
    <>
      {(['Service', 'Menu', 'Money', 'Manage'] as const).map((group) => {
        const list = items.filter((i) => i.group === group && i.to !== 'notifications');
        return (
          list.length > 0 && (
            <div key={group} className="mb-5">
              <p className="mb-1 px-3 text-xs font-medium text-soft">{group}</p>
              {list.map((i) => (
                <NavLink key={i.to} to={`/app/${i.to}`} onClick={onGo} className={navLink}>
                  <i.icon /> {i.label}
                  {i.to === 'orders' && !!fresh && <span className="ml-auto rounded-full bg-brand px-2 text-xs font-semibold text-on-brand tabular-nums">{fresh}</span>}
                </NavLink>
              ))}
            </div>
          )
        );
      })}
    </>
  );
}

function WorkspaceSwitcher() {
  const { me, switchTo } = useSession();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const label = (
    <>
      <Avatar name={ws.name} path={ws.logo_path} className="rounded-lg" />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold">{ws.name}</span>
        <span className="block truncate text-xs text-soft">{ws.subscription.plan_name}</span>
      </span>
    </>
  );
  if (me!.workspaces.length < 2 && ws.role !== 'OWNER') return <div className="flex items-center gap-2.5 p-2">{label}</div>;
  return (
    <Menu
      trigger={
        <button className="flex w-full items-center gap-2.5 rounded-xl p-2 hover:bg-sunken" aria-label={`${ws.name}. Switch restaurant`}>
          {label}
          <ChevronsUpDown className="size-4 text-soft" />
        </button>
      }
      items={[
        ...me!.workspaces.map((w) => ({ label: w.name, icon: <Building2 />, checked: w.restaurant_id === ws.rid, onSelect: () => switchTo(w.restaurant_id) })),
        ws.role === 'OWNER' && { label: 'Add a restaurant', icon: <Plus />, onSelect: () => void navigate('/onboarding') },
      ]}
    />
  );
}

function Frame() {
  const { me, signOut } = useSession();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const { dark, toggle } = useTheme();
  const { connected } = useLive();
  const { data: notes } = useNotifications();
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState(false);
  const items = NAV.filter((i) => ws.can(i.need));
  const tabs = PHONE_TABS.flatMap((to) => items.find((i) => i.to === to) ?? []).slice(0, 4);
  // Chefs on a plan without the kitchen board work from the Orders screen.
  const home = items[0].to === 'orders' && ws.can('kitchen:update') && ws.subscription.has_kds ? 'kitchen' : items[0].to === 'orders' && ws.can('orders:create') ? 'new-order' : items[0].to;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch(true);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const unread = notes?.filter((n) => !n.is_read).length ?? 0;
  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:m-2 focus:rounded-lg focus:bg-surface focus:p-3">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-surface lg:flex print:hidden">
        <div className="border-b p-2"><WorkspaceSwitcher /></div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto p-3"><NavList items={items} /></nav>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b bg-canvas/90 px-3 backdrop-blur sm:px-6 print:hidden">
          <div className="min-w-0 max-w-56 flex-1 lg:hidden"><WorkspaceSwitcher /></div>
          <button onClick={() => setSearch(true)} className="hidden h-9 w-72 items-center gap-2 rounded-lg border bg-surface px-3 text-sm text-soft hover:border-soft lg:flex">
            <Search className="size-4" /> Search pages <kbd className="ml-auto font-sans text-xs">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center">
            <span role="status" className="mr-2 flex items-center gap-1.5 text-xs text-soft" title={connected ? 'New orders appear at once' : 'Checking for new orders every 20 seconds'}>
              <span className={cn('size-2 rounded-full', connected ? 'bg-good' : 'bg-warn')} />
              <span className="max-sm:sr-only">{connected ? 'Live' : 'Reconnecting'}</span>
            </span>
            <IconButton className="lg:hidden max-sm:hidden" label="Search pages" onClick={() => setSearch(true)}><Search /></IconButton>
            <IconButton className="max-sm:hidden" label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
            {ws.can('dashboard:read') && (
              <Link to="/app/notifications" aria-label={unread ? `${unread} unread notifications` : 'Notifications'} className={buttonClass('ghost', 'icon', 'relative')}>
                <Bell />
                {unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-brand" />}
              </Link>
            )}
            <Menu
              trigger={<button className="ml-1 rounded-full" aria-label="Your account"><Avatar name={me!.profile.full_name} path={me!.profile.avatar_path} /></button>}
              items={[
                { label: `${me!.profile.full_name} (${ROLE_LABELS[ws.role]})`, icon: <UserRound />, onSelect: () => void navigate('/app/profile') },
                me!.is_admin && { label: 'Platform admin', icon: <ShieldCheck />, onSelect: () => void navigate('/admin') },
                { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? <Sun /> : <Moon />, onSelect: toggle },
                { label: 'Sign out', icon: <LogOut />, onSelect: () => void signOut() },
              ]}
            />
          </div>
        </header>

        <main id="main" className="mx-auto max-w-7xl p-4 pb-24 sm:p-6 lg:pb-10">
          <PlanBanner />
          <Suspense fallback={<SkeletonRows />}>
            <Routes>
              {items.map((i) => {
                const Screen = SCREENS[i.to];
                return <Route key={i.to} path={i.to} element={<Screen />} />;
              })}
              <Route path="profile" element={<Profile />} />
              <Route path="*" element={<Navigate to={`/app/${home}`} replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-30 grid border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, 1fr)` }}>
        {tabs.map((i) => (
          <NavLink key={i.to} to={`/app/${i.to}`} className="flex h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium text-soft aria-[current=page]:text-brand [&_svg]:size-5">
            <i.icon /> {i.label}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className="flex h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium text-soft [&_svg]:size-5">
          <MenuIcon /> More
        </button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="All pages">
        <nav aria-label="All pages"><NavList items={items} onGo={() => setMore(false)} /></nav>
      </Dialog>
      <CommandMenu open={search} onClose={() => setSearch(false)} items={items} />
    </div>
  );
}

export default function Shell() {
  const { status, name } = useWorkspace();
  const { signOut } = useSession();
  if (status === 'SUSPENDED')
    return (
      <div className="mx-auto max-w-lg space-y-3 p-4 pt-16">
        <WorkspaceSwitcher />
        <Empty icon={<Building2 />} title={`${name} is suspended`} action={<Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>}>
          Nothing has been deleted. Please contact support to open it again.
        </Empty>
      </div>
    );
  return (
    <LiveOrders>
      <Frame />
    </LiveOrders>
  );
}
