import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Printer, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { Bill, Offer, Order, OrderStatus, Payment, PaymentMethod } from '../../../shared/types';
import { BillBadge, ORDER_STATUS, OrderBadge, OrderLines, TotalRows } from '../../components/order';
import { Button, buttonClass, Dialog, IconButton, Input, Loaded, Notice, Segmented, Select } from '../../components/ui';
import { ORDER_WITH_BILL, useAction, useRestaurant } from '../../lib/data';
import { formatDateTime, formatTime, inr } from '../../lib/format';
import { useLive } from '../../lib/live';
import { printReceipt } from '../../lib/print';
import { useWorkspace } from '../../lib/session';
import { rpc, run, supabase } from '../../lib/supabase';

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  PENDING: { to: 'PREPARING', label: 'Start cooking' },
  ACCEPTED: { to: 'PREPARING', label: 'Start cooking' },
  PREPARING: { to: 'READY', label: 'Mark ready' },
  READY: { to: 'SERVED', label: 'Mark served' },
};

/** What the signed-in person may do with an order. The database checks the same rules. */
export function useOrderActions() {
  const { can, readOnly } = useWorkspace();
  const { patch, refetch } = useLive();
  const kitchen = can('kitchen:update');
  // The card moves at once; if the database says no, the list is reloaded and the error shown.
  const status = useAction(
    async (a: { id: string; to: OrderStatus; reason?: string }) => {
      if (a.to !== 'CANCELLED') patch({ id: a.id, status: a.to });
      try {
        return await rpc<Order>('set_order_status', { p_order_id: a.id, p_status: a.to, p_reason: a.reason ?? '' });
      } catch (err) {
        void refetch();
        throw err;
      }
    },
    { refresh: ['order', 'order-history', 'dashboard'], onDone: patch }
  );
  return {
    status,
    next: (o: Order) => (readOnly || (!kitchen && !(o.status === 'READY' && can('orders:create'))) ? undefined : NEXT[o.status]),
    canCancel: (o: Order) => !readOnly && !['SERVED', 'CANCELLED'].includes(o.status) && !o.bill?.paid && (kitchen || (can('orders:create') && o.status === 'PENDING')),
    canEdit: (o: Order) => !readOnly && can('orders:edit_draft') && ['PENDING', 'ACCEPTED'].includes(o.status) && o.bill?.status !== 'PAID',
  };
}

const REASONS = ['Guest changed their mind', 'Item not available', 'Wrong table', 'Duplicate order'];

export function CancelDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const { status } = useOrderActions();
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState('');
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cancel ${order.order_number}?`}
      hint="This cannot be undone. An unpaid bill for it becomes void."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Keep order</Button>
          <Button variant="danger" loading={status.isPending} disabled={reason === 'Other' && !other.trim()} onClick={() => status.mutate({ id: order.id, to: 'CANCELLED', reason: reason === 'Other' ? other : reason }, { onSuccess: onClose })}>
            Cancel order
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {[...REASONS, 'Other'].map((r) => <option key={r}>{r}</option>)}
        </Select>
        {reason === 'Other' && <Input label="What happened?" maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} autoFocus />}
      </div>
    </Dialog>
  );
}

/** One place to see an order, move it along, bill it, take payment and print. */
export function OrderDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useWorkspace();
  const { orders } = useLive();
  const live = orders?.find((o) => o.id === id);
  const saved = useQuery({ queryKey: ['order', id], enabled: !live, queryFn: () => run<Order>(supabase.from('orders').select(ORDER_WITH_BILL).eq('id', id).single()) });
  const { status, next, canCancel, canEdit } = useOrderActions();
  const [cancelling, setCancelling] = useState(false);
  const order = live ?? saved.data;
  const step = order && next(order);

  if (cancelling && order) return <CancelDialog order={order} onClose={() => { setCancelling(false); }} />;
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={order ? `${order.order_number} · Table ${order.table_label}` : 'Order'}
      footer={
        order && (step || canCancel(order) || canEdit(order)) ? (
          <>
            {canCancel(order) && <Button variant="danger" onClick={() => setCancelling(true)}><X /> Cancel order</Button>}
            {canEdit(order) && <Link to={`/app/new-order?edit=${order.id}`} className={buttonClass('secondary')}><Pencil /> Edit items</Link>}
            {step && <Button loading={status.isPending} onClick={() => status.mutate({ id: order.id, to: step.to })}>{step.label}</Button>}
          </>
        ) : undefined
      }
    >
      <Loaded query={{ data: order, error: saved.error, refetch: saved.refetch }}>
        {(o) => (
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2 text-sm text-soft">
                <OrderBadge status={o.status} /> {formatDateTime(o.created_at)} · {o.source === 'QR' ? 'Ordered by guest' : 'Taken by staff'}
              </div>
              {o.cancel_reason && <Notice tone="bad">{o.cancel_reason}</Notice>}
              <OrderLines items={o.items} />
              {o.notes && <Notice tone="warn">{o.notes}</Notice>}
              {(o.guest_name || o.guest_phone) && <p className="text-sm text-soft">Guest: {[o.guest_name, can('billing:read') && o.guest_phone].filter(Boolean).join(', ')}</p>}
              <ol className="space-y-1.5 border-l pl-4 text-sm">
                {o.history.map((h, i) => (
                  <li key={i} className="flex justify-between gap-3"><span>{ORDER_STATUS[h.status].label}</span><time className="text-soft">{formatTime(h.at)}</time></li>
                ))}
              </ol>
            </div>
            <BillPanel order={o} />
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}

const REFRESH = ['order', 'order-history', 'bills', 'payments', 'dashboard'];

function BillPanel({ order }: { order: Order }) {
  const { rid, can, readOnly } = useWorkspace();
  const { patch } = useLive();
  const { data } = useRestaurant();
  const bill = order.bill;
  const offers = useQuery({ queryKey: ['offers', rid], enabled: can('offers:read'), queryFn: () => run<Offer[]>(supabase.from('offers').select('*').eq('restaurant_id', rid).order('code')) });
  const payments = useQuery({ queryKey: ['payments', bill?.id], enabled: can('billing:read') && Boolean(bill?.paid), queryFn: () => run<Payment[]>(supabase.from('payments').select('*').eq('bill_id', bill!.id).order('created_at')) });

  const applied = (b: Bill) => patch({ id: order.id, bill: b, ...(b.status === 'PAID' && order.status === 'SERVED' && { closed_at: b.paid_at }) });
  const make = useAction((code: string) => rpc<Bill>('create_bill', { p_order_id: order.id, p_offer_code: code || null }), { refresh: REFRESH, onDone: applied });

  if (order.status === 'CANCELLED' && !bill) return null;
  const now = Date.now();
  const usable = offers.data?.filter((o) => o.is_active && Date.parse(o.starts_at) <= now && Date.parse(o.ends_at) >= now && o.min_order <= order.subtotal) ?? [];
  const open = bill?.status === 'PENDING' || bill?.status === 'PARTIAL';

  return (
    <div className="h-fit space-y-4 rounded-xl bg-sunken p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{bill ? bill.bill_number : 'Bill'}</h3>
        {bill && <BillBadge status={bill.status} />}
      </div>
      {!bill && (
        <>
          <p className="text-sm text-soft">Items come to {inr(order.subtotal)} before tax.</p>
          {can('billing:write') && <Button className="w-full" disabled={readOnly} loading={make.isPending} onClick={() => make.mutate('')}>Create bill</Button>}
        </>
      )}
      {bill && (
        <>
          {open && bill.upi_claimed_at && <Notice tone="warn">The guest says they paid by UPI at {formatTime(bill.upi_claimed_at)}. Check your UPI app before you confirm.</Notice>}
          {open && can('billing:write') && (usable.length > 0 || bill.offer_code) && (
            <Select label="Offer" value={bill.offer_code ?? ''} disabled={make.isPending || readOnly} onChange={(e) => make.mutate(e.target.value)}>
              <option value="">No offer</option>
              {bill.offer_code && !usable.some((o) => o.code === bill.offer_code) && <option>{bill.offer_code}</option>}
              {usable.map((o) => <option key={o.id} value={o.code}>{o.code} · {o.title}</option>)}
            </Select>
          )}
          <TotalRows totals={bill} offer={bill.offer_code} cgst={bill.cgst_percent} sgst={bill.sgst_percent} />
          {payments.data?.map((p) => (
            <div key={p.id} className="flex justify-between text-sm text-soft">
              <span>{{ CASH: 'Cash', UPI: 'UPI', CARD: 'Card' }[p.method]} · {formatTime(p.created_at)}{p.reference && ` · ${p.reference}`}</span>
              <span className="tabular-nums">{inr(p.amount)}</span>
            </div>
          ))}
          {open && can('payments:verify') && !readOnly && <PayForm key={`${bill.total}-${bill.paid}`} bill={bill} onPaid={applied} />}
          {can('billing:read') && bill.status !== 'VOID' && data && (
            <Button variant="secondary" className="w-full" onClick={() => void printReceipt(bill, order, data.restaurant, data.settings).catch(() => toast.error('The receipt could not be opened. Please try again.'))}>
              <Printer /> Print receipt
            </Button>
          )}
        </>
      )}
    </div>
  );
}

interface Leg {
  method: PaymentMethod;
  amount: string;
  reference: string;
}

function PayForm({ bill, onPaid }: { bill: Bill; onPaid: (b: Bill) => void }) {
  const due = Math.round((bill.total - bill.paid) * 100) / 100;
  const [legs, setLegs] = useState<Leg[]>([{ method: bill.upi_claimed_at ? 'UPI' : 'CASH', amount: String(due), reference: '' }]);
  const [received, setReceived] = useState('');
  const sum = Math.round(legs.reduce((a, l) => a + (Number(l.amount) || 0), 0) * 100) / 100;
  const pay = useAction(() => rpc<Bill>('record_payment', { p_bill_id: bill.id, p_legs: legs.map((l) => ({ ...l, amount: Number(l.amount) })), p_note: '' }), {
    refresh: REFRESH,
    success: (b) => (b.status === 'PAID' ? `${b.bill_number} is paid` : `${inr(b.total - b.paid)} still due`),
    onDone: onPaid,
  });
  const set = (n: number, change: Partial<Leg>) => setLegs(legs.map((l, i) => (i === n ? { ...l, ...change } : l)));
  const back = legs.length === 1 && legs[0].method === 'CASH' ? Number(received) - sum : 0;

  return (
    <form
      className="space-y-3 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        pay.mutate();
      }}
    >
      {legs.map((l, n) => (
        <div key={n} className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Segmented label="Paid by" value={l.method} onChange={(method) => set(n, { method })} options={[{ value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }, { value: 'CARD', label: 'Card' }]} className="bg-surface [&_button[aria-pressed=true]]:bg-sunken" />
            {legs.length > 1 && <IconButton label="Remove this payment" onClick={() => setLegs(legs.filter((_, i) => i !== n))}><X /></IconButton>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={due} required value={l.amount} onChange={(e) => set(n, { amount: e.target.value })} />
            {l.method === 'CASH' ? (
              legs.length === 1 && <Input label="Cash given" type="number" inputMode="decimal" min="0" step="0.01" value={received} onChange={(e) => setReceived(e.target.value)} />
            ) : (
              <Input label="Reference" maxLength={100} value={l.reference} onChange={(e) => set(n, { reference: e.target.value })} />
            )}
          </div>
        </div>
      ))}
      {back > 0 && <Notice tone="good">Give back {inr(Math.round(back * 100) / 100)}</Notice>}
      {sum > due && <Notice tone="bad">That is {inr(Math.round((sum - due) * 100) / 100)} more than is due.</Notice>}
      <div className="flex gap-2">
        {legs.length < 4 && (
          <Button variant="secondary" onClick={() => setLegs([...legs, { method: 'UPI', amount: sum < due ? String(Math.round((due - sum) * 100) / 100) : '', reference: '' }])}>
            <Plus /> Split
          </Button>
        )}
        <Button type="submit" className="flex-1" loading={pay.isPending} disabled={sum <= 0 || sum > due}>Confirm {inr(sum)}</Button>
      </div>
    </form>
  );
}
