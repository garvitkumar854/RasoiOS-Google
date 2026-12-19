import { useQuery } from '@tanstack/react-query';
import { Bell, CheckCheck, Clock, CreditCard, Info, LifeBuoy, LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import type { Notification } from '../../../shared/types';
import { Illustration } from '../../components/Illustration';
import { Button, Card, Empty, Loaded, PageHeader, Popover, seq } from '../../components/ui';
import { useAction } from '../../lib/data';
import { ago, cn, formatDate } from '../../lib/format';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';

const KIND: Record<string, { icon: LucideIcon; tone: string }> = {
  BILLING: { icon: CreditCard, tone: 'bg-brand-tint text-brand' },
  INACTIVITY: { icon: Clock, tone: 'bg-warn-tint text-warn' },
  SUPPORT: { icon: LifeBuoy, tone: 'bg-good-tint text-good' },
  SYSTEM: { icon: Info, tone: 'bg-sunken text-soft' },
};

export function useNotifications() {
  const { rid, can } = useWorkspace();
  return useQuery({
    queryKey: ['notifications', rid],
    enabled: can('dashboard:read'),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: () => run<Notification[]>(supabase.from('notifications').select('*').eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(30)),
  });
}

function useMarkRead() {
  const { rid } = useWorkspace();
  return useAction((id?: string) => {
    let q = supabase.from('notifications').update({ is_read: true }).eq('restaurant_id', rid).eq('is_read', false);
    if (id) q = q.eq('id', id);
    return run(q);
  }, { refresh: ['notifications'] });
}

function Row({ n, onRead, i = 0 }: { n: Notification; onRead: () => void; i?: number }) {
  const kind = KIND[n.category] ?? KIND.SYSTEM;
  return (
    <button onClick={() => !n.is_read && onRead()} style={seq(i)} className={cn('stagger flex w-full gap-3 rounded-xl p-3 text-left transition-colors hover:bg-sunken/70', !n.is_read && 'bg-brand-tint/40')}>
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-4', kind.tone)}>
        <kind.icon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-3">
          <span className={cn('text-sm', n.is_read ? 'font-medium' : 'font-semibold')}>{n.title}</span>
          <time className="shrink-0 text-xs text-soft">{ago(n.created_at)}</time>
        </span>
        {n.message && <span className="mt-0.5 line-clamp-3 block text-sm whitespace-pre-line text-soft">{n.message}</span>}
      </span>
      {!n.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
    </button>
  );
}

/** The bell in the header: the five latest messages, and a link to all of them. */
export function NotificationBell() {
  const query = useNotifications();
  const read = useMarkRead();
  const unread = query.data?.filter((n) => !n.is_read).length ?? 0;
  return (
    <Popover
      trigger={
        <button aria-label={unread ? `${unread} unread notifications` : 'Notifications'} className="relative grid size-10 place-items-center rounded-[10px] text-soft transition-colors hover:bg-sunken hover:text-ink">
          <Bell className="size-[18px]" />
          {unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-brand ring-2 ring-canvas" />}
        </button>
      }
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <p className="font-display font-semibold">Notifications</p>
        {unread > 0 && (
          <button className="flex items-center gap-1 text-xs font-medium text-brand hover:underline" onClick={() => read.mutate(undefined)}>
            <CheckCheck className="size-3.5" /> Mark all as read
          </button>
        )}
      </div>
      <div className="max-h-[60vh] overflow-y-auto p-1.5">
        {query.data?.length ? (
          query.data.slice(0, 5).map((n) => <Row key={n.id} n={n} onRead={() => read.mutate(n.id)} />)
        ) : (
          <div className="flex flex-col items-center px-4 py-6 text-center">
            <Illustration name="bell" className="h-16" />
            <p className="text-sm font-medium">You are all caught up</p>
            <p className="text-xs text-soft">Messages about your plan and account appear here.</p>
          </div>
        )}
      </div>
      <Link to="/app/notifications" className="block border-t px-4 py-2.5 text-center text-sm font-medium text-brand hover:bg-sunken/60">
        See all notifications
      </Link>
    </Popover>
  );
}

function dayLabel(v: string) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(v).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : formatDate(v);
}

export default function Notifications() {
  const query = useNotifications();
  const read = useMarkRead();
  return (
    <>
      <PageHeader title="Notifications" hint="About your plan, payments and account.">
        {query.data?.some((n) => !n.is_read) && (
          <Button variant="secondary" loading={read.isPending && read.variables === undefined} onClick={() => read.mutate(undefined)}>
            <CheckCheck /> Mark all as read
          </Button>
        )}
      </PageHeader>
      <Loaded query={query}>
        {(list) =>
          list.length ? (
            <div className="space-y-5">
              {[...new Set(list.map((n) => dayLabel(n.created_at)))].map((day) => (
                <section key={day}>
                  <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-soft uppercase">{day}</h2>
                  <Card className="p-1.5">
                    {list.filter((n) => dayLabel(n.created_at) === day).map((n, i) => <Row key={n.id} n={n} i={i} onRead={() => read.mutate(n.id)} />)}
                  </Card>
                </section>
              ))}
            </div>
          ) : (
            <Empty art={<Illustration name="bell" />} title="You are all caught up">Messages about your plan and account appear here.</Empty>
          )
        }
      </Loaded>
    </>
  );
}
