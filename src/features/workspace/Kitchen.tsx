import { ChefHat, Maximize, Volume2, VolumeOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { Order, OrderStatus } from '../../../shared/types';
import { OrderLines } from '../../components/order';
import { Badge, Button, buttonClass, Empty, IconButton, Loaded, PageHeader, Segmented } from '../../components/ui';
import { cn } from '../../lib/format';
import { useLive } from '../../lib/live';
import { useWorkspace } from '../../lib/session';
import { CancelDialog, useOrderActions } from './OrderDialog';

const COLUMNS: { key: string; label: string; has: OrderStatus[] }[] = [
  { key: 'new', label: 'New', has: ['PENDING'] },
  { key: 'cooking', label: 'Cooking', has: ['ACCEPTED', 'PREPARING'] },
  { key: 'ready', label: 'Ready', has: ['READY'] },
];

/** Re-renders every 20 seconds so the waiting times stay right. */
function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function Kitchen() {
  const { subscription, can } = useWorkspace();
  const { orders, error, refetch, sound, setSound } = useLive();
  const [tab, setTab] = useState('new');
  const [view, setView] = useState<'orders' | 'items'>('orders');
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const now = useClock();

  if (!subscription.has_kds)
    return (
      <Empty
        icon={<ChefHat />}
        title="The kitchen board is part of the paid plans"
        action={<div className="flex gap-2"><Link to="/app/orders" className={buttonClass('secondary')}>Use the Orders page</Link>{can('subscription:manage') && <Link to="/app/subscription" className={buttonClass()}>See plans</Link>}</div>}
      >
        On the free plan you can still move every order along from the Orders page.
      </Empty>
    );

  return (
    <>
      <PageHeader title="Kitchen">
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'orders', label: 'By order' }, { value: 'items', label: 'By item' }]} />
        <Button variant={sound ? 'secondary' : 'primary'} onClick={() => setSound(!sound)}>{sound ? <Volume2 /> : <VolumeOff />} Sound {sound ? 'on' : 'off'}</Button>
        <IconButton variant="secondary" className="max-lg:hidden" label="Full screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}><Maximize /></IconButton>
      </PageHeader>
      <Loaded query={{ data: orders, error, refetch }}>
        {(all) =>
          view === 'items' ? (
            <ItemCounts orders={all} />
          ) : (
            <>
              <Segmented label="Stage" className="mb-4 w-fit lg:hidden" value={tab} onChange={setTab} options={COLUMNS.map((c) => ({ value: c.key, label: `${c.label} ${all.filter((o) => c.has.includes(o.status)).length}` }))} />
              <div className="grid gap-4 lg:grid-cols-3">
                {COLUMNS.map((c) => {
                  const list = all.filter((o) => c.has.includes(o.status));
                  return (
                    <section key={c.key} aria-label={c.label} className={cn('rounded-2xl lg:bg-sunken lg:p-3', c.key !== tab && 'max-lg:hidden')}>
                      <h2 className="mb-3 flex items-center justify-between px-1 text-base font-semibold max-lg:hidden">{c.label} <span className="text-soft tabular-nums">{list.length}</span></h2>
                      <div className="space-y-3">
                        {list.map((o) => <Ticket key={o.id} order={o} now={now} onCancel={() => setCancelling(o)} />)}
                        {!list.length && <p className="py-12 text-center text-sm text-soft">Nothing here</p>}
                      </div>
                    </section>
                  );
                })}
              </div>
            </>
          )
        }
      </Loaded>
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}

function Ticket({ order: o, now, onCancel }: { order: Order; now: number; onCancel: () => void }) {
  const { status, next, canCancel } = useOrderActions();
  const step = next(o);
  const minutes = Math.max(0, Math.floor((now - Date.parse(o.created_at)) / 60_000));
  return (
    <article className="animate-up rounded-xl border bg-surface p-4">
      <header className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xl leading-tight font-bold">{o.table_label}</h3>
          <p className="text-sm text-soft">{o.order_number}</p>
        </div>
        <div className="flex items-center gap-1">
          <Badge tone={minutes >= 25 ? 'bad' : minutes >= 15 ? 'warn' : 'neutral'} className="text-sm tabular-nums">{minutes} min</Badge>
          {canCancel(o) && <IconButton label={`Cancel ${o.order_number}`} onClick={onCancel}><X /></IconButton>}
        </div>
      </header>
      <OrderLines items={o.items} prices={false} className="text-base" />
      {o.notes && <p className="mt-3 rounded-lg bg-warn-tint px-3 py-2 text-sm font-medium text-warn">{o.notes}</p>}
      {step && (
        <Button size="lg" variant={o.status === 'READY' ? 'secondary' : 'primary'} className="mt-4 w-full" loading={status.isPending} onClick={() => status.mutate({ id: o.id, to: step.to })}>
          {step.label}
        </Button>
      )}
    </article>
  );
}

/** How many of each dish are still to be cooked, across every order. */
function ItemCounts({ orders }: { orders: Order[] }) {
  const counts = new Map<string, { name: string; n: number; tables: Set<string> }>();
  for (const o of orders.filter((x) => ['PENDING', 'ACCEPTED', 'PREPARING'].includes(x.status)))
    for (const i of o.items) {
      const name = [i.name, i.variant].filter(Boolean).join(' · ');
      const row = counts.get(name) ?? { name, n: 0, tables: new Set() };
      row.n += i.quantity;
      row.tables.add(o.table_label.split(' · ')[0]);
      counts.set(name, row);
    }
  const rows = [...counts.values()].sort((a, b) => b.n - a.n);
  if (!rows.length) return <Empty icon={<ChefHat />} title="Nothing to cook" />;
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-4 rounded-xl border bg-surface p-4">
          <span className="font-display text-3xl font-bold tabular-nums">{r.n}</span>
          <div className="min-w-0">
            <p className="font-medium">{r.name}</p>
            <p className="truncate text-sm text-soft">Tables {[...r.tables].join(', ')}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
