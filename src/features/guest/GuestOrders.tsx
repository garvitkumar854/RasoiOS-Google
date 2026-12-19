import { useQuery } from '@tanstack/react-query';
import { BellRing, Check, ChefHat, LucideIcon, Smartphone, UtensilsCrossed } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { GuestOrder, OrderStatus } from '../../../shared/types';
import { OrderLines, TotalRows } from '../../components/order';
import { Badge, Button, buttonClass, Dialog, Notice } from '../../components/ui';
import { useAction } from '../../lib/data';
import { cn, formatTime, inr } from '../../lib/format';
import { mediaUrl } from '../../lib/media';
import { upiLink } from '../../lib/print';
import { rpc } from '../../lib/supabase';

/** Orders placed from this phone, kept for eight hours so the next guest starts fresh. */
const key = (token: string) => `rasoios-orders-${token.slice(0, 12)}`;
const saved = (token: string): { id: string; at: number }[] => (JSON.parse(localStorage.getItem(key(token)) ?? '[]') as { id: string; at: number }[]).filter((o) => o.at > Date.now() - 8 * 3_600_000);
export const rememberOrder = (token: string, id: string) => localStorage.setItem(key(token), JSON.stringify([...saved(token), { id, at: Date.now() }]));

const finished = (o: GuestOrder) => o.status === 'CANCELLED' || (o.status === 'SERVED' && o.payment_status === 'PAID');

export const useGuestOrders = (slug: string, token: string) =>
  useQuery({
    queryKey: ['guest-orders', token],
    refetchOnWindowFocus: true,
    // Only while the page is on screen and something can still change.
    refetchInterval: (q) => (q.state.data?.some((o) => !finished(o)) ? 30_000 : false),
    queryFn: async () => {
      const list = await Promise.all(saved(token).map(({ id }) => rpc<GuestOrder | null>('get_qr_order', { p_slug: slug, p_token: token, p_order_id: id })));
      return list.filter((o) => o !== null).reverse();
    },
  });

const STEPS: { label: string; icon: LucideIcon; from: OrderStatus[] }[] = [
  { label: 'Received', icon: Check, from: ['PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
  { label: 'Cooking', icon: ChefHat, from: ['ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
  { label: 'Ready', icon: BellRing, from: ['READY', 'SERVED'] },
  { label: 'Served', icon: UtensilsCrossed, from: ['SERVED'] },
];

export const GuestOrders = ({ open, onClose, orders, restaurant, refresh }: { open: boolean; onClose: () => void; orders: GuestOrder[]; restaurant: string; refresh: () => void }) => (
  <Dialog open={open} onClose={onClose} title="Your orders" footer={<Button variant="secondary" className="w-full" onClick={onClose}>Order more</Button>}>
    <div className="space-y-8">
      {!orders.length && <p className="text-sm text-soft">Loading your order…</p>}
      {orders.map((o) => (
        <article key={o.id} className="space-y-4">
          <header className="flex items-center justify-between">
            <h3 className="font-semibold">{o.order_number} <span className="text-sm font-normal text-soft">{formatTime(o.created_at)}</span></h3>
            {o.payment_status === 'PAID' && <Badge tone="good"><Check /> Paid</Badge>}
            {o.status === 'CANCELLED' && <Badge tone="bad">Cancelled</Badge>}
          </header>
          {o.status !== 'CANCELLED' && (
            <ol className="relative flex justify-between" aria-label="Progress">
              <span className="absolute top-4 right-[12.5%] left-[12.5%] h-0.5 rounded-full bg-sunken" aria-hidden />
              <span
                className="absolute top-4 left-[12.5%] h-0.5 rounded-full bg-brand transition-[width] duration-700 ease-(--ease-fluid)"
                style={{ width: `${(Math.max(0, STEPS.filter((s) => s.from.includes(o.status)).length - 1) / (STEPS.length - 1)) * 75}%` }}
                aria-hidden
              />
              {STEPS.map((s, n) => {
                const done = s.from.includes(o.status);
                const now = done && !STEPS[n + 1]?.from.includes(o.status);
                return (
                  <li key={s.label} className={cn('relative flex w-1/4 flex-col items-center gap-1.5 text-center text-xs', done ? 'font-medium' : 'text-soft')} aria-label={`${s.label}${done ? ', done' : ''}`}>
                    <span className={cn('grid size-8 place-items-center rounded-full border-2 transition-colors duration-500 [&_svg]:size-4', done ? 'border-brand bg-brand text-on-brand' : 'border-line bg-surface', now && o.status !== 'SERVED' && 'animate-ring text-brand')}>
                      <s.icon className={cn(now && o.status !== 'SERVED' && 'text-on-brand')} />
                    </span>
                    {s.label}
                  </li>
                );
              })}
            </ol>
          )}
          <OrderLines items={o.items} />
          <TotalRows totals={o.totals} />
          {o.status !== 'CANCELLED' && o.payment_status !== 'PAID' && (o.upi_id || o.upi_qr_path) && <Pay order={o} restaurant={restaurant} refresh={refresh} />}
        </article>
      ))}
    </div>
  </Dialog>
);

function Pay({ order: o, restaurant, refresh }: { order: GuestOrder; restaurant: string; refresh: () => void }) {
  const { slug = '', token = '' } = useParams();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const due = o.amount_due ?? o.totals.total;
  const link = o.upi_id ? upiLink(o.upi_id, restaurant, due, o.order_number) : '';
  useEffect(() => void (link && QRCode.toDataURL(link, { width: 480, margin: 2 }).then(setQr)), [link]);
  const claim = useAction(() => rpc('mark_upi_submitted', { p_slug: slug, p_token: token, p_order_id: o.id }), { success: 'Thank you. The cashier will confirm it.', onDone: refresh });

  if (o.upi_claimed) return <Notice tone="neutral">You told us you paid. The cashier is checking.</Notice>;
  if (!open) return <Button className="w-full" onClick={() => setOpen(true)}>Pay {inr(due)} by UPI</Button>;
  return (
    <div className="space-y-4 rounded-xl bg-sunken p-4 text-center">
      <p className="font-medium">Pay {inr(due)} to {restaurant}</p>
      {(qr || o.upi_qr_path) && <img src={qr || mediaUrl(o.upi_qr_path)!} alt="UPI QR code" className="mx-auto size-48 rounded-xl bg-white object-contain" />}
      {link && <a href={link} className={buttonClass('secondary', 'md', 'w-full')}><Smartphone /> Open a UPI app</a>}
      <Button className="w-full" loading={claim.isPending} onClick={() => claim.mutate()}>I have paid</Button>
      <p className="text-xs text-soft">You can also pay the waiter in cash or by card.</p>
    </div>
  );
}
