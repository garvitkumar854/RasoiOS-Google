import { Volume2, VolumeOff } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import type { Order, OrderStatus } from '../../../shared/types';
import { BillBadge, ORDER_STATUS, OrderBadge, OrderLines } from '../../components/order';
import { Pager } from '../../components/Pager';
import { Badge, Button, buttonClass, Card, Empty, IconButton, Loaded, PageHeader, Segmented } from '../../components/ui';
import { PAGE, useOrderHistory } from '../../lib/data';
import { ago, formatDateTime, inr, plural } from '../../lib/format';
import { useLive } from '../../lib/live';
import { useWorkspace } from '../../lib/session';
import { OrderDialog, useOrderActions } from './OrderDialog';
import { SearchBox } from './TakeOrder';
import { Illustration } from '../../components/Illustration';

type Filter = 'all' | 'new' | 'cooking' | 'ready' | 'served';
const FILTER: Record<Filter, { label: string; has: OrderStatus[] }> = {
  all: { label: 'All open', has: [] },
  new: { label: 'New', has: ['PENDING'] },
  cooking: { label: 'Cooking', has: ['ACCEPTED', 'PREPARING'] },
  ready: { label: 'Ready', has: ['READY'] },
  served: { label: 'To be paid', has: ['SERVED'] },
};

export default function Orders() {
  const { can } = useWorkspace();
  const { sound, setSound } = useLive();
  const [tab, setTab] = useState<'live' | 'history'>('live');
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Orders">
        <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: 'live', label: 'Open' }, { value: 'history', label: 'History' }]} />
        <IconButton variant="secondary" label={sound ? 'Turn off the new order sound' : 'Turn on the new order sound'} onClick={() => setSound(!sound)}>{sound ? <Volume2 /> : <VolumeOff />}</IconButton>
        {can('orders:create') && <Link to="/app/new-order" className={buttonClass()}>Take order</Link>}
      </PageHeader>
      {tab === 'live' ? <OpenOrders onOpen={setOpen} /> : <History onOpen={setOpen} />}
      {open && <OrderDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function OpenOrders({ onOpen }: { onOpen: (id: string) => void }) {
  const live = useLive();
  const { status, next } = useOrderActions();
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <Loaded query={{ data: live.orders, error: live.error, refetch: live.refetch }}>
      {(orders) => {
        const count = (f: Filter) => (f === 'all' ? orders.length : orders.filter((o) => FILTER[f].has.includes(o.status)).length);
        const shown = filter === 'all' ? orders : orders.filter((o) => FILTER[filter].has.includes(o.status));
        return (
          <>
            <Segmented label="Status" className="mb-4 w-fit" value={filter} onChange={setFilter} options={(Object.keys(FILTER) as Filter[]).map((f) => ({ value: f, label: `${FILTER[f].label} ${count(f) || ''}` }))} />
            {shown.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {shown.map((o) => {
                  const step = next(o);
                  return (
                    <Card key={o.id} className="flex flex-col p-4">
                      <button className="mb-3 text-left" onClick={() => onOpen(o.id)}>
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-lg font-semibold">Table {o.table_label}</span>
                          <OrderBadge status={o.status} />
                        </span>
                        <span className="text-sm text-soft">{o.order_number} · {ago(o.created_at)}{o.guest_name && ` · ${o.guest_name}`}</span>
                      </button>
                      <OrderLines items={o.items} prices={false} className="flex-1" />
                      {o.notes && <p className="mt-2 text-sm font-medium text-warn">{o.notes}</p>}
                      <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
                        <span className="flex items-center gap-2 text-sm font-medium tabular-nums">
                          {inr(o.bill?.total ?? o.subtotal)}
                          {o.bill && (o.bill.upi_claimed_at && !['PAID', 'VOID'].includes(o.bill.status) ? <Badge tone="warn">Check UPI</Badge> : <BillBadge status={o.bill.status} />)}
                        </span>
                        <span className="flex gap-2">
                          <Button size="sm" variant="secondary" onClick={() => onOpen(o.id)}>Open</Button>
                          {step && <Button size="sm" onClick={() => status.mutate({ id: o.id, to: step.to })}>{step.label}</Button>}
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Empty art={<Illustration name="plate" />} title={filter === 'all' ? 'No open orders' : 'None right now'}>New orders from QR codes and waiters appear here on their own.</Empty>
            )}
          </>
        );
      }}
    </Loaded>
  );
}

function History({ onOpen }: { onOpen: (id: string) => void }) {
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState('');
  const [find, setFind] = useState('');
  const query = useOrderHistory(page, status, useDeferredValue(find.trim()));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <SearchBox label="Find an order number" value={find} onChange={(v) => { setFind(v); setPage(0); }} />
        <select aria-label="Status" className="h-10 rounded-lg border bg-surface px-3 text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="">Every status</option>
          {(Object.keys(ORDER_STATUS) as OrderStatus[]).map((s) => <option key={s} value={s}>{ORDER_STATUS[s].label}</option>)}
        </select>
      </div>
      <Loaded query={query}>
        {(rows) =>
          rows.length ? (
            <>
              <Card className="divide-y overflow-hidden">{rows.slice(0, PAGE).map((o) => <HistoryRow key={o.id} order={o} onOpen={onOpen} />)}</Card>
              <Pager page={page} more={rows.length > PAGE} onChange={setPage} />
            </>
          ) : (
            <Empty art={<Illustration name="search" />} title="No orders found">Older orders are archived to Backups. Their bills stay on the Billing page.</Empty>
          )
        }
      </Loaded>
    </>
  );
}

const HistoryRow = ({ order: o, onOpen }: { order: Order; onOpen: (id: string) => void }) => (
  <button onClick={() => onOpen(o.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left text-sm hover:bg-sunken">
    <span className="w-20 shrink-0 font-medium">{o.order_number}</span>
    <span className="min-w-0 flex-1">
      <span className="block truncate">Table {o.table_label}</span>
      <span className="block truncate text-xs text-soft">{formatDateTime(o.created_at)} · {plural(o.items.reduce((n, i) => n + i.quantity, 0), 'item')}</span>
    </span>
    <span className="max-sm:hidden">{o.bill && <BillBadge status={o.bill.status} />}</span>
    <OrderBadge status={o.status} />
    <span className="w-20 text-right font-medium tabular-nums">{inr(o.bill?.total ?? o.subtotal)}</span>
  </button>
);
