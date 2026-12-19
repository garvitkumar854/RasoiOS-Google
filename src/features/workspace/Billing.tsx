import { useDeferredValue, useState } from 'react';
import type { Bill } from '../../../shared/types';
import { BillBadge, OrderBadge, TotalRows } from '../../components/order';
import { Pager } from '../../components/Pager';
import { Badge, Button, Card, Dialog, Empty, Loaded, Notice, PageHeader, Section, Segmented } from '../../components/ui';
import { PAGE, useBills } from '../../lib/data';
import { formatDateTime, inr } from '../../lib/format';
import { useLive } from '../../lib/live';
import { useWorkspace } from '../../lib/session';
import { OrderDialog } from './OrderDialog';
import { SearchBox } from './TakeOrder';
import { Illustration } from '../../components/Illustration';

export default function Billing() {
  const { can } = useWorkspace();
  const { orders } = useLive();
  const [tab, setTab] = useState<'unpaid' | 'paid' | 'all'>('unpaid');
  const [page, setPage] = useState(0);
  const [find, setFind] = useState('');
  const [order, setOrder] = useState<string | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const query = useBills(page, tab, useDeferredValue(find.trim()));
  const noBill = orders?.filter((o) => !o.bill && o.status !== 'CANCELLED') ?? [];

  return (
    <>
      <PageHeader title="Billing">
        <SearchBox label="Find an invoice number" value={find} onChange={(v) => { setFind(v); setPage(0); }} />
      </PageHeader>
      {noBill.length > 0 && can('billing:write') && (
        <Section title="Ready to bill" className="mb-5">
          <ul className="-my-2 divide-y">
            {noBill.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">Table {o.table_label}</span>
                  <span className="text-xs text-soft">{o.order_number}</span>
                </span>
                <span className="max-sm:hidden"><OrderBadge status={o.status} /></span>
                <span className="tabular-nums">{inr(o.subtotal)}</span>
                <Button size="sm" variant="secondary" onClick={() => setOrder(o.id)}>Bill</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Segmented label="Bills" className="mb-4 w-fit" value={tab} onChange={(t) => { setTab(t); setPage(0); }} options={[{ value: 'unpaid', label: 'Unpaid' }, { value: 'paid', label: 'Paid' }, { value: 'all', label: 'All' }]} />
      <Loaded query={query}>
        {(rows) =>
          rows.length ? (
            <>
              <Card className="divide-y overflow-hidden">
                {rows.slice(0, PAGE).map((b) => (
                  <button key={b.id} onClick={() => (b.order_id ? setOrder(b.order_id) : setBill(b))} className="flex w-full items-center gap-4 px-4 py-3 text-left text-sm hover:bg-sunken">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{b.bill_number}</span>
                      <span className="block truncate text-xs text-soft">Table {b.table_label} · {formatDateTime(b.created_at)}</span>
                    </span>
                    {b.upi_claimed_at && ['PENDING', 'PARTIAL'].includes(b.status) && <Badge tone="warn">Check UPI</Badge>}
                    <BillBadge status={b.status} />
                    <span className="w-24 text-right font-medium tabular-nums">{inr(b.total)}</span>
                  </button>
                ))}
              </Card>
              <Pager page={page} more={rows.length > PAGE} onChange={setPage} />
            </>
          ) : (
            <Empty art={<Illustration name="receipt" />} title={tab === 'unpaid' && !find ? 'Every bill is paid' : 'No bills found'} />
          )
        }
      </Loaded>
      {order && <OrderDialog id={order} onClose={() => setOrder(null)} />}
      {bill && (
        <Dialog open onClose={() => setBill(null)} title={bill.bill_number} hint={`Table ${bill.table_label} · ${formatDateTime(bill.created_at)}`}>
          <div className="space-y-4">
            <TotalRows totals={bill} offer={bill.offer_code} cgst={bill.cgst_percent} sgst={bill.sgst_percent} />
            <Notice tone="neutral">The items of this order were archived. You can find them in the archive file on the Backups page.</Notice>
          </div>
        </Dialog>
      )}
    </>
  );
}
