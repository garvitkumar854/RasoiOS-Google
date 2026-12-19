import { Building2, ChevronsLeft, ChevronsUpDown, LayoutGrid, LogOut, Moon, Plus, Search, ShieldCheck, Sparkles, Sun, UserRound, Volume2, VolumeX } from 'lucide-react';
import { ComponentType, lazy, ReactNode, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router';
import { ROLE_LABELS } from '../../../shared/rbac';
import { LogoMark } from '../../components/Logo';
import { Avatar, Button, Dialog, Empty, IconButton, Kbd, Menu, Notice, SkeletonRows } from '../../components/ui';
import { cn, daysUntil, formatDate } from '../../lib/format';
import { LiveOrders, useLive } from '../../lib/live';
import { useSession, useWorkspace } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { CallsButton } from './Calls';
import { CommandMenu } from './CommandMenu';
import { NAV, NavItem, PHONE_TABS } from './nav';
import NotificationsPage, { NotificationBell } from './Notifications';

const LOADERS: Record<string, () => Promise<{ default: ComponentType }>> = {
  dashboard: () => import('./Dashboard'),
  orders: () => import('./Orders'),
  'new-order': () => import('./TakeOrder'),
  kitchen: () => import('./Kitchen'),
  tables: () => import('./Tables'),
  menu: () => import('./MenuEditor'),
  offers: () => import('./Offers'),
  billing: () => import('./Billing'),
  reports: () => import('./Reports'),
  customers: () => import('./Customers'),
  staff: () => import('./Staff'),
  settings: () => import('./Settings'),
  backups: () => import('./Backups'),
  subscription: () => import('./Subscription'),
  notifications: async () => ({ default: NotificationsPage }),
};
const SCREENS = Object.fromEntries(Object.entries(LOADERS).map(([k, load]) => [k, lazy(load)]));
const Profile = lazy(() => import('./Profile'));

/** Downloads a screen's code before it is opened, so it appears without a wait. */
const preload = (to: string) => void LOADERS[to]?.().catch(() => {});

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
  <div className="mb-5 animate-in">
    <Notice tone={tone} action={action}>{children}</Notice>
  </div>
);

/** Small counts beside a page name: new orders, guests calling. */
function useCounts(): Record<string, { n: number; tone: string } | undefined> {
  const { orders, calls } = useLive();
  const fresh = orders?.filter((o) => o.status === 'PENDING').length ?? 0;
  const cooking = orders?.filter((o) => ['PENDING', 'ACCEPTED', 'PREPARING'].includes(o.status)).length ?? 0;
  const waiting = calls.filter((c) => c.status === 'OPEN').length;
  return {
    orders: fresh ? { n: fresh, tone: 'bg-brand text-on-brand' } : undefined,
    kitchen: cooking ? { n: cooking, tone: 'bg-sunken text-soft' } : undefined,
    tables: waiting ? { n: waiting, tone: 'bg-warn text-white dark:text-black animate-ring' } : undefined,
  };
}

const GROUPS = ['Service', 'Menu', 'Money', 'Manage'] as const;

function NavList({ items, mini, onGo }: { items: NavItem[]; mini?: boolean; onGo?: () => void }) {
  const counts = useCounts();
  return (
    <>
      {GROUPS.map((group) => {
        const list = items.filter((i) => i.group === group && i.to !== 'notifications');
        return (
          list.length > 0 && (
            <div key={group} className="mb-4">
              <p className={cn('mb-1 px-3 text-[11px] font-semibold tracking-wider text-soft/80 uppercase', mini && 'sr-only')}>{group}</p>
              {list.map((i) => {
                const count = counts[i.to];
                return (
                  <NavLink
                    key={i.to}
                    to={`/app/${i.to}`}
                    onClick={onGo}
                    onMouseEnter={() => preload(i.to)}
                    onFocus={() => preload(i.to)}
                    title={mini ? i.label : undefined}
                    className={cn(
                      'group relative flex h-9 items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-soft transition-colors hover:bg-sunken hover:text-ink aria-[current=page]:bg-brand-tint aria-[current=page]:text-brand [&_svg]:size-[18px] [&_svg]:shrink-0',
                      mini && 'justify-center px-0'
                    )}
                  >
                    <span className="absolute top-2 bottom-2 -left-3 w-[3px] scale-y-0 rounded-r-full bg-brand transition-transform group-aria-[current=page]:scale-y-100" />
                    <i.icon />
                    <span className={cn('truncate', mini && 'sr-only')}>{i.label}</span>
                    {count && (
                      <span className={cn('grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-5 font-semibold tabular-nums', count.tone, mini ? 'absolute -top-1 -right-1 min-w-4 px-1 text-[10px] leading-4' : 'ml-auto')}>
                        {count.n}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          )
        );
      })}
    </>
  );
}

function WorkspaceSwitcher({ mini }: { mini?: boolean }) {
  const { me, switchTo } = useSession();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const label = (
    <>
      <Avatar name={ws.name} path={ws.logo_path} className="rounded-[10px]" />
      <span className={cn('min-w-0 flex-1 text-left', mini && 'sr-only')}>
        <span className="block truncate text-sm font-semibold">{ws.name}</span>
        <span className="block truncate text-xs text-soft">{ROLE_LABELS[ws.role]}</span>
      </span>
    </>
  );
  if (me!.workspaces.length < 2 && ws.role !== 'OWNER') return <div className="flex items-center gap-2.5 p-1.5">{label}</div>;
  return (
    <Menu
      trigger={
        <button className={cn('flex w-full items-center gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-sunken', mini && 'justify-center')} aria-label={`${ws.name}. Switch restaurant`}>
          {label}
          {!mini && <ChevronsUpDown className="size-4 shrink-0 text-soft" />}
        </button>
      }
      items={[
        ...me!.workspaces.map((w) => ({ label: w.name, icon: <Building2 />, checked: w.restaurant_id === ws.rid, onSelect: () => switchTo(w.restaurant_id) })),
        ws.role === 'OWNER' && { label: 'Add a restaurant', icon: <Plus />, onSelect: () => void navigate('/onboarding') },
      ]}
    />
  );
}

/** Plan name and days left, at the foot of the sidebar. */
function PlanCard({ mini }: { mini: boolean }) {
  const { subscription: s, can } = useWorkspace();
  if (mini || !can('subscription:manage')) return null;
  const left = s.ends_at ? daysUntil(s.ends_at) : null;
  return (
    <Link to="/app/subscription" className="mx-3 mb-3 block rounded-xl border bg-linear-to-br from-brand-tint/80 to-surface p-3 transition-colors hover:border-brand/40">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Sparkles className="size-4 text-brand" /> {s.plan_name}
      </p>
      <p className="mt-0.5 text-xs text-soft">
        {s.state === 'TRIALING' && left !== null ? `Free trial, ${Math.max(0, left)} days left` : s.is_free ? 'Upgrade for the kitchen board and more' : left !== null ? `Renews in ${Math.max(0, left)} days` : 'Active'}
      </p>
    </Link>
  );
}

const MINI = 'rasoios-nav';

function Frame() {
  const { me, signOut } = useSession();
  const ws = useWorkspace();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { dark, toggle } = useTheme();
  const { connected, sound, setSound } = useLive();
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState(false);
  const [mini, setMini] = useState(() => localStorage.getItem(MINI) === 'on');
  const items = NAV.filter((i) => ws.can(i.need));
  const tabs = PHONE_TABS.flatMap((to) => items.find((i) => i.to === to) ?? []).slice(0, 4);
  const counts = useCounts();
  // Chefs on a plan without the kitchen board work from the Orders screen.
  const home = items[0].to === 'orders' && ws.can('kitchen:update') && ws.has('kitchen') ? 'kitchen' : items[0].to === 'orders' && ws.can('orders:create') ? 'new-order' : items[0].to;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch(true);
      }
    };
    addEventListener('keydown', onKey);
    // The most used screens download quietly once the first one is showing.
    const idle = setTimeout(() => tabs.forEach((t) => preload(t.to)), 2500);
    return () => {
      removeEventListener('keydown', onKey);
      clearTimeout(idle);
    };
  }, []);

  const flip = () => {
    localStorage.setItem(MINI, mini ? 'off' : 'on');
    setMini(!mini);
  };

  return (
    <div className={cn('bg-app min-h-dvh lg:grid', mini ? 'lg:grid-cols-[4.5rem_1fr]' : 'lg:grid-cols-[16rem_1fr]')}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:m-2 focus:rounded-lg focus:bg-surface focus:p-3">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-surface/70 backdrop-blur-xl lg:flex print:hidden">
        <div className={cn('flex h-14 items-center gap-2 px-4', mini && 'justify-center px-0')}>
          <Link to={`/app/${home}`} aria-label="RasoiOS home" className="flex items-center gap-2 font-display font-bold tracking-tight">
            <LogoMark className="size-7" />
            {!mini && <span>Rasoi<span className="text-brand">OS</span></span>}
          </Link>
          {!mini && (
            <button onClick={flip} className="ml-auto rounded-md p-1 text-soft transition-colors hover:bg-sunken hover:text-ink" aria-label="Make the sidebar narrow" title="Make the sidebar narrow">
              <ChevronsLeft className="size-4" />
            </button>
          )}
        </div>
        <div className={cn('px-3 pb-2', mini && 'px-2')}><WorkspaceSwitcher mini={mini} /></div>
        <nav aria-label="Main" className={cn('flex-1 overflow-y-auto px-3 pt-2', mini && 'px-2')}><NavList items={items} mini={mini} /></nav>
        <PlanCard mini={mini} />
        {mini && (
          <button onClick={flip} className="mx-auto mb-3 rounded-md p-2 text-soft hover:bg-sunken hover:text-ink" aria-label="Make the sidebar wide" title="Make the sidebar wide">
            <ChevronsLeft className="size-4 rotate-180" />
          </button>
        )}
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b bg-canvas/80 px-3 backdrop-blur-xl sm:px-6 print:hidden">
          <div className="min-w-0 max-w-56 flex-1 lg:hidden"><WorkspaceSwitcher /></div>
          <button onClick={() => setSearch(true)} className="hidden h-9 w-72 items-center gap-2 rounded-[10px] border bg-surface px-3 text-sm text-soft shadow-xs transition-colors hover:border-line-strong lg:flex">
            <Search className="size-4" /> Search pages <span className="ml-auto"><Kbd>Ctrl K</Kbd></span>
          </button>
          <div className="ml-auto flex items-center">
            <span role="status" className="mr-1.5 flex items-center gap-1.5 rounded-full px-2 py-1 text-xs text-soft" title={connected ? 'New orders appear at once' : 'Checking for new orders every 20 seconds'}>
              <span className="relative flex size-2">
                {connected && <span className="absolute inset-0 animate-ping rounded-full bg-good/60" />}
                <span className={cn('relative size-2 rounded-full', connected ? 'bg-good' : 'bg-warn')} />
              </span>
              <span className="max-sm:sr-only">{connected ? 'Live' : 'Reconnecting'}</span>
            </span>
            <IconButton className="lg:hidden max-sm:hidden" label="Search pages" onClick={() => setSearch(true)}><Search /></IconButton>
            {ws.can('tables:read') && <CallsButton />}
            <IconButton label={sound ? 'Turn sounds off' : 'Play a sound for new orders and calls'} onClick={() => setSound(!sound)}>{sound ? <Volume2 /> : <VolumeX />}</IconButton>
            <IconButton className="max-sm:hidden" label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
            {ws.can('dashboard:read') && <NotificationBell />}
            <Menu
              trigger={<button className="ml-1.5 rounded-full transition-transform active:scale-95" aria-label="Your account"><Avatar name={me!.profile.full_name} path={me!.profile.avatar_path} /></button>}
              items={[
                { label: `${me!.profile.full_name} (${ROLE_LABELS[ws.role]})`, icon: <UserRound />, onSelect: () => void navigate('/app/profile') },
                me!.is_admin && { label: 'Platform admin', icon: <ShieldCheck />, onSelect: () => void navigate('/admin') },
                { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? <Sun /> : <Moon />, onSelect: toggle },
                { label: 'Sign out', icon: <LogOut />, onSelect: () => void signOut() },
              ]}
            />
          </div>
        </header>

        <main id="main" className="mx-auto max-w-7xl p-4 pb-28 sm:p-6 lg:pb-10">
          <PlanBanner />
          <Suspense fallback={<SkeletonRows />}>
            <div key={pathname} className="animate-in">
              <Routes>
                {items.map((i) => {
                  const Screen = SCREENS[i.to];
                  return <Route key={i.to} path={i.to} element={<Screen />} />;
                })}
                <Route path="profile" element={<Profile />} />
                <Route path="*" element={<Navigate to={`/app/${home}`} replace />} />
              </Routes>
            </div>
          </Suspense>
        </main>
      </div>

      <nav aria-label="Shortcuts" className="fixed inset-x-3 bottom-3 z-30 grid rounded-2xl border bg-surface/90 p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-xl lg:hidden print:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, 1fr)` }}>
        {tabs.map((i) => (
          <NavLink key={i.to} to={`/app/${i.to}`} className="group relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium text-soft transition-colors aria-[current=page]:text-brand [&_svg]:size-5">
            <span className="grid h-7 w-12 place-items-center rounded-full transition-colors group-aria-[current=page]:bg-brand-tint"><i.icon /></span>
            {i.label}
            {counts[i.to] && <span className={cn('absolute top-1 right-[calc(50%-1.5rem)] grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-bold', counts[i.to]!.tone)}>{counts[i.to]!.n}</span>}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className="flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium text-soft [&_svg]:size-5">
          <span className="grid h-7 w-12 place-items-center"><LayoutGrid /></span> More
        </button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="All pages">
        <nav aria-label="All pages" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {items.map((i) => (
            <NavLink key={i.to} to={`/app/${i.to}`} onClick={() => setMore(false)} className="flex flex-col items-center gap-2 rounded-2xl border bg-surface p-3 text-center text-xs font-medium transition-colors hover:border-brand/40 aria-[current=page]:border-brand aria-[current=page]:bg-brand-tint aria-[current=page]:text-brand [&_svg]:size-5">
              <span className="grid size-10 place-items-center rounded-xl bg-sunken text-ink"><i.icon /></span>
              {i.label}
            </NavLink>
          ))}
          <NavLink to="/app/profile" onClick={() => setMore(false)} className="flex flex-col items-center gap-2 rounded-2xl border bg-surface p-3 text-center text-xs font-medium [&_svg]:size-5">
            <span className="grid size-10 place-items-center rounded-xl bg-sunken"><UserRound /></span>
            Profile
          </NavLink>
        </nav>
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
