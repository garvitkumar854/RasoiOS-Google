import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Clock, Flame, Languages, MapPin, Moon, ReceiptText, Search, ShoppingBag, Star, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { billTotals } from '../../../shared/money';
import type { GuestOrder, PublicMenu, QrTable } from '../../../shared/types';
import { Illustration } from '../../components/Illustration';
import { LogoMark } from '../../components/Logo';
import { AddControl, ItemOptions, TotalRows } from '../../components/order';
import { Avatar, Badge, Button, Dialog, Empty, FoodMark, Input, Notice, Spinner, Stepper, Textarea } from '../../components/ui';
import { Cart, describe, menuPrice, unitPrice, useCart } from '../../lib/cart';
import { cn, inr, plural } from '../../lib/format';
import { mediaUrl } from '../../lib/media';
import { rpc } from '../../lib/supabase';
import { useBrandColor, useTheme } from '../../lib/theme';
import { CallWaiter } from './CallWaiter';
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
  useBrandColor(menu.data?.restaurant.brand_color ?? undefined);
  useEffect(() => {
    if (menu.data) document.title = `${menu.data.restaurant.name} menu`;
  }, [menu.data]);

  const error = menu.error ?? table.error;
  if (error)
    return (
      <div className="mx-auto max-w-lg p-5 pt-20">
        <Empty art={<Illustration name="table" />} title="This menu could not be opened" action={<Button onClick={() => location.reload()}>Try again</Button>}>{error.message}</Empty>
      </div>
    );
  if (!menu.data || !table.data) return <Spinner />;
  return <Menu menu={menu.data} table={table.data} refresh={() => void menu.refetch()} />;
}

const glass = 'grid size-10 place-items-center rounded-full bg-black/20 text-white backdrop-blur-md transition-colors hover:bg-black/30 [&_svg]:size-[18px]';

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
  const [detail, setDetail] = useState<Item | null>(null);
  const [open, setOpen] = useState<'cart' | 'orders' | null>(null);
  const [active, setActive] = useState(categories[0]?.id);

  const text = find.trim().toLowerCase();
  const shown = (i: Item) => (!veg || i.food_type === 'VEG') && (!text || `${i.name} ${i.name_hi} ${i.description} ${i.tags.join(' ')}`.toLowerCase().includes(text));
  const groups = useMemo(
    () => categories.map((c) => ({ ...c, rows: items.filter((i) => i.category_id === c.id && shown(i)) })).filter((c) => c.rows.length),
    [categories, items, veg, text]
  );
  const best = text ? [] : items.filter((i) => i.is_bestseller && i.in_stock && shown(i)).slice(0, 10);
  const named = (x: { name: string; name_hi: string }) => (hindi && x.name_hi) || x.name;
  const add = (i: Item) => (i.variants.length || i.addons.length ? setOptions(i) : cart.add(i));
  const total = cart.billLines.reduce((n, l) => n + l.total, 0);

  // Highlights the category that is on screen.
  useEffect(() => {
    const observer = new IntersectionObserver((seen) => seen.forEach((e) => e.isIntersecting && setActive(e.target.id.slice(4))), { rootMargin: '-25% 0px -65% 0px' });
    groups.forEach((g) => document.getElementById(`cat-${g.id}`) && observer.observe(document.getElementById(`cat-${g.id}`)!));
    return () => observer.disconnect();
  }, [groups]);
  useEffect(() => {
    document.getElementById(`chip-${active}`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [active]);

  const waiting = orders.data?.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status)).length ?? 0;
  const control = (i: Item, small = false) =>
    table.accepting_orders || !i.in_stock ? (
      <AddControl name={i.name} soldOut={!i.in_stock} quantity={cart.quantityOf(i.id)} onAdd={() => add(i)} onRemove={() => cart.removeOne(i.id)} small={small} />
    ) : null;

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto min-h-dvh max-w-3xl bg-surface pb-36 shadow-xs">
        <header>
          <div className="relative h-32 overflow-hidden bg-brand bg-linear-to-br from-brand-glow/40 via-brand to-brand-strong sm:h-40">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_10%,rgb(255_255_255/0.32),transparent_45%),radial-gradient(circle_at_90%_80%,rgb(255_255_255/0.16),transparent_40%)]" />
            <div className="absolute inset-0 [background-image:radial-gradient(rgb(255_255_255/0.16)_1px,transparent_1px)] [background-size:14px_14px]" />
            <div className="absolute top-4 right-4 flex gap-2">
              {items.some((i) => i.name_hi) && (
                <button className={glass} aria-label={hindi ? 'Show in English' : 'हिन्दी में देखें'} title={hindi ? 'English' : 'हिन्दी'} onClick={() => setHindi(!hindi)}>
                  <Languages />
                </button>
              )}
              <button className={glass} aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</button>
            </div>
          </div>
          <div className="relative -mt-10 px-4">
            <Avatar name={r.name} path={r.logo_path} className="size-20 rounded-2xl text-xl shadow-md ring-4 ring-surface" />
            <h1 className="mt-3 text-2xl leading-tight font-bold">{r.name}</h1>
            {r.description && <p className="mt-1 line-clamp-2 text-sm text-soft">{r.description}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone="brand" className="px-2.5 py-1">Table {table.table_number}</Badge>
              <Badge tone={table.accepting_orders ? 'good' : 'neutral'} dot className="px-2.5 py-1">{table.accepting_orders ? 'Taking orders' : 'Ordering closed'}</Badge>
              {r.city && <Badge className="px-2.5 py-1"><MapPin /> {r.city}</Badge>}
            </div>
          </div>
        </header>

        <div className="space-y-3 px-4 pt-4">
          {!table.accepting_orders && <Notice tone="warn">Ordering from the phone is closed right now. Please ask your waiter.</Notice>}
          {r.menu_notice && <Notice tone="brand">{r.menu_notice}</Notice>}
          {!!orders.data?.length && (
            <button onClick={() => setOpen('orders')} className="flex w-full animate-up items-center gap-3 rounded-2xl border bg-linear-to-r from-brand-tint/70 to-surface px-4 py-3 text-left text-sm transition-colors hover:border-brand/40">
              <span className="grid size-10 place-items-center rounded-xl bg-surface text-brand shadow-xs">{waiting ? <Clock className="size-5" /> : <ReceiptText className="size-5" />}</span>
              <span className="flex-1">
                <span className="block font-semibold">{waiting ? `${plural(waiting, 'order')} on the way` : 'Your orders and bill'}</span>
                <span className="text-xs text-soft">Track it, see the bill and pay</span>
              </span>
              <ChevronRight className="size-5 text-brand" />
            </button>
          )}
        </div>

        <div className="sticky top-0 z-10 mt-4 border-b bg-surface/90 backdrop-blur-xl">
          <div className="flex items-center gap-2 px-4 pt-3 pb-2.5">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-soft" />
              <input type="search" aria-label="Search the menu" placeholder="Search dishes" value={find} onChange={(e) => setFind(e.target.value)} className="h-10 w-full rounded-xl border border-transparent bg-sunken pr-3 pl-9 text-sm transition-colors placeholder:text-soft focus:border-brand/40 focus:bg-surface focus:outline-none" />
            </label>
            <button aria-pressed={veg} onClick={() => setVeg(!veg)} className="flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors aria-pressed:border-good/50 aria-pressed:bg-good-tint aria-pressed:text-good">
              <FoodMark type="VEG" /> Veg
            </button>
          </div>
          <nav aria-label="Categories" className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-3">
            {groups.map((c) => (
              <a
                key={c.id}
                id={`chip-${c.id}`}
                href={`#cat-${c.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: 'smooth' });
                }}
                aria-current={active === c.id || undefined}
                className="flex h-8 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium whitespace-nowrap text-soft transition-colors aria-[current]:border-ink aria-[current]:bg-ink aria-[current]:text-surface"
              >
                {named(c)}
                <span className="ml-1.5 text-xs opacity-60">{c.rows.length}</span>
              </a>
            ))}
          </nav>
        </div>

        {best.length > 0 && (
          <section className="pt-6" aria-labelledby="best">
            <h2 id="best" className="flex items-center gap-2 px-4 text-lg font-bold"><Star className="size-5 fill-warn text-warn" /> Bestsellers</h2>
            <div className="no-scrollbar mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
              {best.map((i) => (
                <article key={i.id} className="w-40 shrink-0 snap-start">
                  <button onClick={() => setDetail(i)} className="block w-full" aria-label={`About ${i.name}`}>
                    {i.image_path ? (
                      <img src={mediaUrl(i.image_path, true)!} alt="" loading="lazy" className="aspect-square w-full rounded-2xl object-cover shadow-xs" />
                    ) : (
                      <span className="grid aspect-square w-full place-items-center rounded-2xl bg-linear-to-br from-brand-tint to-sunken font-display text-3xl font-bold text-brand/60">{i.name[0]}</span>
                    )}
                  </button>
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold"><FoodMark type={i.food_type} /> <span className="truncate">{named(i)}</span></p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-sm font-medium tabular-nums">{menuPrice(i)}</span>
                    {control(i, true)}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <main className="px-4">
          {groups.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-32 pt-7">
              <h2 className="text-lg font-bold">{named(c)}</h2>
              <ul className="divide-y">
                {c.rows.map((i) => (
                  <li key={i.id} className={cn('flex gap-4 py-5', !i.in_stock && 'opacity-55')}>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <FoodMark type={i.food_type} />
                        {i.is_bestseller && <Badge tone="warn"><Star className="fill-current" /> Bestseller</Badge>}
                        {['HOT', 'EXTRA_HOT'].includes(i.spice_level) && <Badge tone="bad"><Flame /> Spicy</Badge>}
                      </p>
                      <button onClick={() => setDetail(i)} className="mt-1.5 text-left text-[15px] leading-snug font-semibold hover:text-brand">{named(i)}</button>
                      <p className="mt-0.5 text-[15px] font-semibold tabular-nums">{menuPrice(i)}</p>
                      {i.description && <p className="mt-1.5 line-clamp-2 text-sm text-soft">{i.description}</p>}
                      {i.tags.length > 0 && <p className="mt-1.5 text-xs text-soft">{i.tags.join(' · ')}</p>}
                    </div>
                    <div className="flex w-32 shrink-0 flex-col items-center">
                      {i.image_path && (
                        <button onClick={() => setDetail(i)} aria-label={`Photo of ${i.name}`} className="block">
                          <img src={mediaUrl(i.image_path, true)!} alt="" loading="lazy" className="size-32 rounded-2xl object-cover shadow-xs" />
                        </button>
                      )}
                      <div className={cn('relative', i.image_path ? '-mt-5' : 'my-auto')}>{control(i)}</div>
                      {(i.variants.length > 0 || i.addons.length > 0) && i.in_stock && <span className="mt-1 text-[11px] text-soft">Customisable</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!groups.length && (
            <div className="py-10">
              <Empty art={<Illustration name={items.length ? 'search' : 'menu'} />} title={items.length ? 'Nothing matches' : 'The menu is being prepared'}>
                {items.length ? 'Try another word, or turn off Veg.' : 'Please ask your waiter.'}
              </Empty>
            </div>
          )}
        </main>

        <footer className="mt-10 px-4 text-center text-xs text-soft">
          {table.gst_enabled && <p>GST is added to the bill.</p>}
          {!table.branded && (
            <a href="/" target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-colors hover:text-ink">
              Powered by <LogoMark className="size-4" /> <b className="font-semibold">RasoiOS</b>
            </a>
          )}
        </footer>
      </div>

      {table.can_call && <CallWaiter table={table.table_number} initial={table.calls} lifted={cart.count > 0} />}
      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-3xl animate-up p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button onClick={() => setOpen('cart')} className="flex h-15 w-full items-center gap-3 rounded-2xl bg-brand bg-linear-to-b from-white/14 to-transparent px-4 text-left text-on-brand shadow-lg transition-transform active:scale-[0.99]">
            <span className="grid size-9 place-items-center rounded-xl bg-white/18"><ShoppingBag className="size-5" /></span>
            <span className="leading-tight">
              <span className="block text-xs opacity-85">{plural(cart.count, 'item')}</span>
              <span key={total} className="block animate-in font-semibold tabular-nums">{inr(total)}</span>
            </span>
            <span className="ml-auto flex items-center gap-1 font-semibold">View order <ChevronRight className="size-5" /></span>
          </button>
        </div>
      )}
      {options && <ItemOptions item={options} onClose={() => setOptions(null)} onAdd={(o) => cart.add(options, o)} />}
      {detail && (
        <Dialog open onClose={() => setDetail(null)} title={named(detail)}>
          {detail.image_path && <img src={mediaUrl(detail.image_path)!} alt="" className="mb-4 aspect-square w-full rounded-2xl object-cover sm:aspect-[4/3]" />}
          <p className="flex flex-wrap items-center gap-2">
            <FoodMark type={detail.food_type} />
            {detail.is_bestseller && <Badge tone="warn"><Star className="fill-current" /> Bestseller</Badge>}
            {['HOT', 'EXTRA_HOT'].includes(detail.spice_level) && <Badge tone="bad"><Flame /> Spicy</Badge>}
          </p>
          {detail.description && <p className="mt-3 text-sm text-soft">{detail.description}</p>}
          {detail.tags.length > 0 && <p className="mt-2 text-xs text-soft">{detail.tags.join(' · ')}</p>}
          <div className="mt-5 flex items-center justify-between">
            <span className="text-lg font-semibold tabular-nums">{menuPrice(detail)}</span>
            {control(detail)}
          </div>
        </Dialog>
      )}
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
  const totals = billTotals(cart.billLines, table);

  async function place() {
    setBusy(true);
    try {
      const order = await rpc<GuestOrder>('place_qr_order', { p_slug: slug, p_token: token, p: { ...cart.payload(), ...guest, notes } });
      localStorage.setItem(GUEST, JSON.stringify(guest));
      cart.clear();
      setNotes('');
      toast.success(`Order ${order.order_number} sent to the kitchen`);
      onPlaced(order);
    } catch (err) {
      toast.error((err as Error).message);
      onStale(); // something may have just sold out
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open && cart.count > 0} onClose={onClose} title="Your order" hint={`Table ${table.table_number}`} icon={<ShoppingBag />} footer={<Button type="submit" form="guest" size="lg" className="w-full" loading={busy}>Place order · {inr(totals.total)}</Button>}>
      <form id="guest" className="space-y-5" onSubmit={(e) => { e.preventDefault(); void place(); }}>
        <ul className="divide-y">
          {cart.lines.map((l) => (
            <li key={l.key} className="flex items-center gap-3 py-3 first:pt-0">
              <FoodMark type={l.item.food_type} />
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
        <div className="rounded-2xl bg-sunken/60 p-4">
          <TotalRows totals={totals} cgst={table.cgst_percent} sgst={table.sgst_percent} />
        </div>
      </form>
    </Dialog>
  );
}
