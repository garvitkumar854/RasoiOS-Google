import { useQuery } from '@tanstack/react-query';
import { Flame, Languages, Moon, ReceiptText, Search, ShoppingBag, Star, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { billTotals } from '../../../shared/money';
import type { GuestOrder, PublicMenu, QrTable } from '../../../shared/types';
import { AddControl, ItemOptions, TotalRows } from '../../components/order';
import { Avatar, Badge, Button, Dialog, Empty, FoodMark, IconButton, Input, Notice, Spinner, Stepper, Textarea } from '../../components/ui';
import { Cart, describe, menuPrice, unitPrice, useCart } from '../../lib/cart';
import { cn, inr } from '../../lib/format';
import { mediaUrl } from '../../lib/media';
import { rpc } from '../../lib/supabase';
import { useBrandColor, useTheme } from '../../lib/theme';
import { GuestOrders, rememberOrder, useGuestOrders } from './GuestOrders';

type Item = PublicMenu['items'][number];

/** Served from Vercel's CDN. If that fails, the database answers directly. */
async function loadMenu(slug: string): Promise<PublicMenu> {
  const res = await fetch(`/api/menu?slug=${encodeURIComponent(slug)}`).catch(() => null);
  if (res?.ok) return res.json();
  const menu = res?.status === 404 ? null : await rpc<PublicMenu | null>('get_public_menu', { p_slug: slug });
  if (!menu) throw new Error('This menu is not available. Please ask your waiter.');
  return menu;
}

export default function GuestMenu() {
  const { slug = '', token = '' } = useParams();
  const menu = useQuery({ queryKey: ['public-menu', slug], queryFn: () => loadMenu(slug) });
  const table = useQuery({ queryKey: ['qr-table', slug, token], retry: false, queryFn: () => rpc<QrTable>('get_qr_table', { p_slug: slug, p_token: token }) });
  useBrandColor(menu.data?.restaurant.brand_color);
  useEffect(() => {
    if (menu.data) document.title = `${menu.data.restaurant.name} menu`;
  }, [menu.data]);

  const error = menu.error ?? table.error;
  if (error)
    return (
      <div className="mx-auto max-w-lg p-5 pt-20">
        <Empty title="This menu could not be opened" action={<Button onClick={() => location.reload()}>Try again</Button>}>{error.message}</Empty>
      </div>
    );
  if (!menu.data || !table.data) return <Spinner />;
  return <Menu menu={menu.data} table={table.data} refresh={() => void menu.refetch()} />;
}

function Menu({ menu, table, refresh }: { menu: PublicMenu; table: QrTable; refresh: () => void }) {
  const { slug = '', token = '' } = useParams();
  const { restaurant: r, categories, items } = menu;
  const { dark, toggle } = useTheme();
  const cart = useCart();
  const orders = useGuestOrders(slug, token);
  const [find, setFind] = useState('');
  const [veg, setVeg] = useState(false);
  const [hindi, setHindi] = useState(false);
  const [options, setOptions] = useState<Item | null>(null);
  const [open, setOpen] = useState<'cart' | 'orders' | null>(null);
  const [active, setActive] = useState(categories[0]?.id);

  const text = find.trim().toLowerCase();
  const groups = useMemo(
    () =>
      categories
        .map((c) => ({ ...c, rows: items.filter((i) => i.category_id === c.id && (!veg || i.food_type === 'VEG') && (!text || `${i.name} ${i.name_hi} ${i.description} ${i.tags.join(' ')}`.toLowerCase().includes(text))) }))
        .filter((c) => c.rows.length),
    [categories, items, veg, text]
  );
  const named = (x: { name: string; name_hi: string }) => (hindi && x.name_hi) || x.name;

  // Highlights the category that is on screen.
  useEffect(() => {
    const observer = new IntersectionObserver((seen) => seen.forEach((e) => e.isIntersecting && setActive(e.target.id.slice(4))), { rootMargin: '-25% 0px -65% 0px' });
    groups.forEach((g) => document.getElementById(`cat-${g.id}`) && observer.observe(document.getElementById(`cat-${g.id}`)!));
    return () => observer.disconnect();
  }, [groups]);
  useEffect(() => {
    document.getElementById(`chip-${active}`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [active]);

  const waiting = orders.data?.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status)).length;
  return (
    <div className="mx-auto min-h-dvh max-w-3xl bg-surface pb-28">
      <header className="flex items-center gap-3 px-4 pt-5 pb-4">
        <Avatar name={r.name} path={r.logo_path} className="size-14 rounded-2xl text-base" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl leading-tight font-bold">{r.name}</h1>
          <p className="line-clamp-2 text-sm text-soft">{r.description || r.city}</p>
          <p className="mt-0.5 text-sm font-medium text-brand">Table {table.table_number}</p>
        </div>
        {items.some((i) => i.name_hi) && <IconButton label={hindi ? 'English' : 'हिन्दी'} onClick={() => setHindi(!hindi)}><Languages /></IconButton>}
        <IconButton label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
      </header>

      {!table.accepting_orders && <div className="px-4 pb-4"><Notice tone="warn">Ordering from the phone is closed right now. Please ask your waiter.</Notice></div>}
      {r.menu_notice && <div className="px-4 pb-4"><Notice tone="brand">{r.menu_notice}</Notice></div>}
      {!!orders.data?.length && (
        <div className="px-4 pb-4">
          <button onClick={() => setOpen('orders')} className="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm hover:border-brand">
            <ReceiptText className="size-5 text-brand" />
            <span className="flex-1 font-medium">{waiting ? `${waiting} ${waiting === 1 ? 'order' : 'orders'} on the way` : 'Your orders and bill'}</span>
            <span className="font-medium text-brand">View</span>
          </button>
        </div>
      )}

      <div className="sticky top-0 z-10 border-b bg-surface">
        <div className="flex items-center gap-2 px-4 py-2.5">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute top-3 left-3 size-4 text-soft" />
            <input type="search" aria-label="Search the menu" placeholder="Search dishes" value={find} onChange={(e) => setFind(e.target.value)} className="h-10 w-full rounded-lg bg-sunken pr-3 pl-9 text-sm outline-brand placeholder:text-soft" />
          </label>
          <button aria-pressed={veg} onClick={() => setVeg(!veg)} className="flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium aria-pressed:border-good aria-pressed:bg-good-tint aria-pressed:text-good">
            <FoodMark type="VEG" /> Veg only
          </button>
        </div>
        <nav aria-label="Categories" className="no-scrollbar flex gap-5 overflow-x-auto px-4">
          {groups.map((c) => (
            <a key={c.id} id={`chip-${c.id}`} href={`#cat-${c.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: 'smooth' }); }} aria-current={active === c.id || undefined} className="border-b-2 border-transparent py-2.5 text-sm font-medium whitespace-nowrap text-soft aria-[current]:border-brand aria-[current]:text-ink">
              {named(c)}
            </a>
          ))}
        </nav>
      </div>

      <main className="px-4">
        {groups.map((c) => (
          <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-28 pt-6">
            <h2 className="text-xl font-bold">{named(c)}</h2>
            <ul className="divide-y">
              {c.rows.map((i) => (
                <li key={i.id} className={cn('flex gap-4 py-4', !i.in_stock && 'opacity-60')}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <FoodMark type={i.food_type} />
                      {i.is_bestseller && <Badge tone="warn"><Star className="fill-current" /> Bestseller</Badge>}
                      {['HOT', 'EXTRA_HOT'].includes(i.spice_level) && <Badge tone="bad"><Flame /> Spicy</Badge>}
                    </p>
                    <h3 className="mt-1.5 leading-snug font-semibold">{named(i)}</h3>
                    <p className="text-sm font-medium tabular-nums">{menuPrice(i)}</p>
                    {i.description && <p className="mt-1 line-clamp-3 text-sm text-soft">{i.description}</p>}
                    {i.tags.length > 0 && <p className="mt-1 text-xs text-soft">{i.tags.join(' · ')}</p>}
                  </div>
                  <div className="flex w-28 shrink-0 flex-col items-center">
                    {i.image_path && <img src={mediaUrl(i.image_path, true)!} alt="" loading="lazy" className="size-28 rounded-xl object-cover" />}
                    <div className={i.image_path ? '-mt-5' : 'my-auto'}>
                      {table.accepting_orders || !i.in_stock ? (
                        <AddControl name={i.name} soldOut={!i.in_stock} quantity={cart.quantityOf(i.id)} onAdd={() => (i.variants.length || i.addons.length ? setOptions(i) : cart.add(i))} onRemove={() => cart.removeOne(i.id)} />
                      ) : null}
                    </div>
                    {(i.variants.length > 0 || i.addons.length > 0) && i.in_stock && <span className="mt-1 text-xs text-soft">Has options</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!groups.length && <div className="py-10"><Empty title={items.length ? 'Nothing matches' : 'The menu is being prepared'}>{items.length ? 'Try another word, or turn off Veg only.' : 'Please ask your waiter.'}</Empty></div>}
      </main>

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-3xl animate-up bg-linear-to-t from-surface from-60% p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button size="lg" className="h-14 w-full justify-between rounded-xl" onClick={() => setOpen('cart')}>
            <span className="flex items-center gap-2"><ShoppingBag /> {cart.count} {cart.count === 1 ? 'item' : 'items'}</span>
            <span>View order</span>
          </Button>
        </div>
      )}
      {options && <ItemOptions item={options} onClose={() => setOptions(null)} onAdd={(o) => cart.add(options, o)} />}
      <CartSheet
        open={open === 'cart'}
        onClose={() => setOpen(null)}
        cart={cart}
        table={table}
        onStale={refresh}
        onPlaced={(o) => {
          rememberOrder(token, o.id);
          void orders.refetch();
          setOpen('orders');
        }}
      />
      <GuestOrders open={open === 'orders'} onClose={() => setOpen(null)} orders={orders.data ?? []} restaurant={r.name} refresh={() => void orders.refetch()} />
    </div>
  );
}

const GUEST = 'rasoios-guest';

function CartSheet({ open, onClose, cart, table, onPlaced, onStale }: { open: boolean; onClose: () => void; cart: Cart; table: QrTable; onPlaced: (o: GuestOrder) => void; onStale: () => void }) {
  const { slug = '', token = '' } = useParams();
  const [guest, setGuest] = useState<{ guest_name: string; guest_phone: string }>(() => JSON.parse(localStorage.getItem(GUEST) ?? '{"guest_name":"","guest_phone":""}'));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function place() {
    setBusy(true);
    try {
      const order = await rpc<GuestOrder>('place_qr_order', { p_slug: slug, p_token: token, p: { ...cart.payload(), ...guest, notes } });
      localStorage.setItem(GUEST, JSON.stringify(guest));
      cart.clear();
      setNotes('');
      onPlaced(order);
    } catch (err) {
      toast.error((err as Error).message);
      onStale(); // something may have just sold out
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open && cart.count > 0} onClose={onClose} title="Your order" hint={`Table ${table.table_number}`} footer={<Button type="submit" form="guest" size="lg" className="w-full" loading={busy}>Place order</Button>}>
      <form id="guest" className="space-y-5" onSubmit={(e) => { e.preventDefault(); void place(); }}>
        <ul className="divide-y">
          {cart.lines.map((l) => (
            <li key={l.key} className="flex items-center gap-3 py-3 first:pt-0">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">{l.item.name}</p>
                {describe(l) && <p className="text-soft">{describe(l)}</p>}
                {l.notes && <p className="text-soft">Note: {l.notes}</p>}
              </div>
              <Stepper label={`Quantity of ${l.item.name}`} value={l.quantity} onChange={(n) => cart.setQuantity(l.key, n)} />
              <span className="w-16 text-right text-sm font-medium tabular-nums">{inr(unitPrice(l) * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Your name" autoComplete="name" maxLength={80} value={guest.guest_name} onChange={(e) => setGuest({ ...guest, guest_name: e.target.value })} />
          <Input label={table.require_guest_phone ? 'Phone' : 'Phone (optional)'} type="tel" autoComplete="tel" minLength={8} maxLength={20} required={table.require_guest_phone} value={guest.guest_phone} onChange={(e) => setGuest({ ...guest, guest_phone: e.target.value })} />
        </div>
        <Textarea label="Note for the kitchen" rows={2} maxLength={300} placeholder="Allergies, less oil…" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <TotalRows totals={billTotals(cart.billLines, table)} cgst={table.cgst_percent} sgst={table.sgst_percent} />
      </form>
    </Dialog>
  );
}
