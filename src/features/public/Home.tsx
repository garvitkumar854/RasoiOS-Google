import {
  ArrowRight,
  BarChart3,
  BellRing,
  Check,
  ChefHat,
  ConciergeBell,
  GlassWater,
  LayoutDashboard,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserRound,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { billTotals, inr } from '../../../shared/money';
import type { FoodType, OrderLine } from '../../../shared/types';
import { LogoMark } from '../../components/Logo';
import { AddControl, OrderLines, TotalRows } from '../../components/order';
import { Badge, buttonClass, FoodMark } from '../../components/ui';
import { CartItem, useCart } from '../../lib/cart';
import { cn } from '../../lib/format';
import { Accent, Faq, SectionHead } from './parts';

const dish = (id: string, name: string, price: number, food_type: FoodType): CartItem => ({ id, name, price, food_type, category_id: 'x', variants: [], addons: [] });
const DISHES = [dish('1', 'Paneer Tikka', 260, 'VEG'), dish('2', 'Dal Makhani', 240, 'VEG'), dish('3', 'Chicken Biryani', 340, 'NON_VEG'), dish('4', 'Butter Naan', 60, 'VEG')];
const GST = { gst_enabled: true, cgst_percent: 2.5, sgst_percent: 2.5, service_charge_percent: 0 };

/** The real ordering, kitchen and billing pieces, wired together so visitors can try the idea. */
function TryIt() {
  const cart = useCart([{ key: '1||', item: DISHES[0], variant_id: null, addon_ids: [], notes: '', quantity: 1 }]);
  const items: OrderLine[] = cart.lines.map((l) => ({ menu_item_id: l.item.id, category_id: 'x', name: l.item.name, food_type: l.item.food_type, quantity: l.quantity, unit_price: l.item.price, variant: null, addons: [], total: l.item.price * l.quantity, notes: '' }));
  return (
    <div className="grid gap-4 md:grid-cols-[1.1fr_1fr]">
      <div className="relative rounded-[2.2rem] border-[7px] border-ink/90 bg-surface p-4 pt-6 shadow-xl dark:border-line-strong">
        <span className="absolute top-2 left-1/2 h-1.5 w-16 -translate-x-1/2 rounded-full bg-ink/15" aria-hidden />
        <p className="text-xs font-medium text-soft">Guest's phone</p>
        <p className="font-display text-lg font-bold">Table 4</p>
        <ul className="mt-2 divide-y">
          {DISHES.map((d) => (
            <li key={d.id} className="flex min-h-16 items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium"><FoodMark type={d.food_type} /> {d.name}</p>
                <p className="text-sm text-soft tabular-nums">{inr(d.price)}</p>
              </div>
              <AddControl name={d.name} quantity={cart.quantityOf(d.id)} onAdd={() => cart.add(d)} onRemove={() => cart.removeOne(d.id)} />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex-1 rounded-2xl border bg-surface p-4 shadow-sm">
          <p className="mb-3 flex items-center justify-between text-xs font-medium text-soft"><span className="flex items-center gap-1.5"><ChefHat className="size-3.5" /> Kitchen</span> {items.length > 0 && <Badge tone="brand" dot>New</Badge>}</p>
          {items.length ? <OrderLines items={items} prices={false} /> : <p className="text-sm text-soft">Add a dish on the phone.</p>}
        </div>
        <div className="rounded-2xl border bg-surface p-4 shadow-sm">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-medium text-soft"><ReceiptText className="size-3.5" /> Cashier</p>
          <TotalRows totals={billTotals(cart.billLines, GST)} cgst={2.5} sgst={2.5} />
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ hero art

const Chip = ({ icon, tone, title, note, className, style }: { icon: ReactNode; tone: string; title: string; note: string; className?: string; style?: CSSProperties }) => (
  <div style={style} className={cn('absolute z-10 flex animate-float items-center gap-3 rounded-2xl border bg-surface/90 py-2.5 pr-4 pl-2.5 shadow-lg backdrop-blur-md', className)}>
    <span className={cn('grid size-9 place-items-center rounded-xl [&_svg]:size-[18px]', tone)}>{icon}</span>
    <span className="text-left leading-tight">
      <span className="block text-sm font-semibold">{title}</span>
      <span className="text-xs text-soft">{note}</span>
    </span>
  </div>
);

const FLOOR = ['free', 'seated', 'cooking', 'ready', 'seated', 'free', 'calling', 'seated', 'free', 'cooking', 'seated', 'free'];
const FLOOR_STYLE: Record<string, string> = {
  free: 'border-dashed text-soft',
  seated: 'border-brand/25 bg-brand-tint/70 text-brand',
  cooking: 'border-warn/30 bg-warn-tint text-warn',
  ready: 'border-good/30 bg-good-tint text-good',
  calling: 'border-warn bg-warn-tint text-warn animate-ring',
};

/** A drawing of the product made from the app's own styles. Decorative only. */
function ProductShot() {
  return (
    <div className="relative mx-auto mt-16 max-w-5xl px-2 sm:mt-20" aria-hidden>
      <div className="absolute inset-x-10 -top-6 -bottom-6 -z-10 rounded-[3rem] bg-linear-to-b from-brand/20 to-transparent blur-3xl" />
      <div className="overflow-hidden rounded-2xl border bg-surface shadow-xl ring-1 ring-black/5 sm:rounded-3xl">
        <div className="flex items-center gap-2 border-b bg-sunken/60 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="mx-auto rounded-md bg-surface px-10 py-1 text-[11px] text-soft max-sm:hidden">rasoios.app/app</span>
        </div>
        <div className="flex">
          <div className="hidden w-44 shrink-0 border-r p-3 md:block">
            <div className="flex items-center gap-2 px-2 py-1.5 text-sm font-bold"><LogoMark className="size-6" /> Spice Route</div>
            {[['Home', LayoutDashboard, true], ['Orders', ReceiptText], ['Kitchen', ChefHat], ['Tables', Utensils], ['Reports', BarChart3], ['Staff', Users]].map(([label, Icon, on]) => {
              const I = Icon as typeof ChefHat;
              return (
                <div key={label as string} className={cn('mt-1 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px]', on ? 'bg-brand-tint font-semibold text-brand' : 'text-soft')}>
                  <I className="size-4" /> {label as string}
                </div>
              );
            })}
          </div>
          <div className="min-w-0 flex-1 p-4 sm:p-6">
            <p className="text-[11px] font-semibold tracking-wide text-soft uppercase">Friday, 18 December</p>
            <p className="font-display text-lg font-bold sm:text-xl">Good evening, Asha</p>
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[['Sales today', '₹18,420', '+12% vs yesterday'], ['Orders', '64', '9 open now'], ['Average bill', '₹612', '30 bills paid'], ['Tables', '9 of 14', 'in use']].map(([l, v, n], i) => (
                <div key={l} className={cn('rounded-xl border p-3', i > 1 && 'max-lg:hidden')}>
                  <p className="text-[11px] font-medium text-soft">{l}</p>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums">{v}</p>
                  <p className={cn('text-[11px]', i === 0 ? 'text-good' : 'text-soft')}>{n}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
              <div className="rounded-xl border p-3">
                <p className="text-[11px] font-medium text-soft">Sales, last 7 days</p>
                <svg viewBox="0 0 300 90" className="mt-2 h-24 w-full [animation:reveal_1.6s_var(--ease-fluid)_0.4s_both]" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--chart-1)" stopOpacity="0.25" /><stop offset="1" stopColor="var(--chart-1)" stopOpacity="0" /></linearGradient>
                  </defs>
                  <path d="M0,70 C30,62 45,40 75,46 S120,72 150,50 S200,18 225,28 S270,12 300,8 L300,90 L0,90Z" fill="url(#hero-fade)" />
                  <path d="M0,70 C30,62 45,40 75,46 S120,72 150,50 S200,18 225,28 S270,12 300,8" fill="none" stroke="var(--chart-1)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                </svg>
              </div>
              <div className="rounded-xl border p-3 max-lg:hidden">
                <p className="text-[11px] font-medium text-soft">Your floor</p>
                <div className="mt-2 grid grid-cols-6 gap-1.5">
                  {FLOOR.map((s, i) => <span key={i} className={cn('grid aspect-square place-items-center rounded-md border text-[10px] font-semibold', FLOOR_STYLE[s])}>{i + 1}</span>)}
                </div>
              </div>
            </div>
            <div className="mt-3 rounded-xl border p-3">
              <p className="text-[11px] font-medium text-soft">Waiting longest</p>
              {[['A-121', 'Table 2', 'Cooking', 'text-warn'], ['A-122', 'Table 5', 'Ready', 'text-good'], ['A-123', 'Garden 1', 'New', 'text-brand']].map(([o, t, s, c]) => (
                <p key={o} className="mt-2 flex items-center gap-3 border-t pt-2 text-xs first-of-type:border-0">
                  <b className="w-12 font-semibold">{o}</b><span className="flex-1 text-soft">{t}</span><span className={cn('font-semibold', c)}>{s}</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* The guest's phone, over the corner of the screen, where only the order list sits. */}
      <div className="absolute right-3 -bottom-28 hidden w-48 rotate-3 rounded-[2rem] border-[6px] border-ink/90 bg-surface shadow-xl sm:block xl:-right-8 dark:border-line-strong">
        <div className="relative h-20 overflow-hidden rounded-t-[1.5rem] bg-brand bg-linear-to-br from-brand-glow/50 to-brand-strong">
          <span className="absolute inset-0 [background-image:radial-gradient(rgb(255_255_255/0.18)_1px,transparent_1px)] [background-size:10px_10px]" />
        </div>
        <div className="-mt-6 px-3 pb-3">
          <span className="relative grid size-11 place-items-center rounded-xl bg-surface font-display font-bold text-brand shadow-md ring-2 ring-surface">SR</span>
          <p className="mt-1.5 text-sm font-bold">Spice Route</p>
          <p className="text-[10px] text-soft">Table 6 · Taking orders</p>
          {[['Paneer Tikka', '₹260', 'VEG'], ['Chicken Biryani', '₹340', 'NON_VEG']].map(([n, p, t]) => (
            <div key={n} className="mt-2 flex items-center gap-2 border-t pt-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 truncate text-[11px] font-semibold"><FoodMark type={t as FoodType} /> {n}</p>
                <p className="text-[11px] text-soft">{p}</p>
              </div>
              <span className="rounded-md border border-brand/25 px-2 py-0.5 text-[10px] font-bold text-brand">ADD</span>
            </div>
          ))}
          <div className="mt-3 flex justify-end">
            <span className="flex items-center gap-1 rounded-full bg-ink px-2.5 py-1.5 text-[10px] font-semibold text-surface shadow-md"><ConciergeBell className="size-3" /> Call waiter</span>
          </div>
        </div>
      </div>

      <Chip className="-top-6 left-4 max-sm:hidden xl:-left-14" tone="bg-warn-tint text-warn" icon={<BellRing />} title="Table 6 is calling" note="Asked for the bill · just now" />
      <Chip className="top-1/4 -right-20 max-xl:hidden" style={{ animationDelay: '-2.5s' }} tone="bg-good-tint text-good" icon={<ChefHat />} title="Order A-124 ready" note="Paneer Tikka × 2" />
      <Chip className="-bottom-8 left-8 max-sm:hidden" style={{ animationDelay: '-4.5s' }} tone="bg-brand-tint text-brand" icon={<Wallet />} title="₹1,240 paid by UPI" note="Table 3 · bill closed" />
    </div>
  );
}

// ------------------------------------------------------------------ sections

const FACTS = [
  { value: '0%', label: 'commission on your orders' },
  { value: '~1 s', label: 'for an order to reach the kitchen' },
  { value: '2', label: 'languages on every menu' },
  { value: '6', label: 'QR card designs to print' },
];

function Visual({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border bg-canvas/60 p-4', className)} aria-hidden>{children}</div>;
}

const BENTO: { icon: typeof QrCode; title: string; text: string; span?: string; visual: ReactNode }[] = [
  {
    icon: QrCode,
    title: 'QR menu guests love',
    text: 'Photos, sizes, add-ons, veg filter and Hindi names. Guests order and follow every dish from their own phone, with no app to install.',
    span: 'lg:col-span-2',
    visual: (
      <div className="flex gap-3 overflow-hidden">
        {[['Paneer Tikka', '₹260', 'VEG', 'from-brand/30'], ['Chicken Biryani', '₹340', 'NON_VEG', 'from-warn/30'], ['Masala Dosa', '₹180', 'VEG', 'from-good/25']].map(([n, p, t, g]) => (
          <div key={n} className="w-40 shrink-0 rounded-xl border bg-surface p-2 shadow-xs">
            <div className={cn('h-20 rounded-lg bg-linear-to-br to-sunken', g)} />
            <p className="mt-2 flex items-center gap-1 truncate text-xs font-semibold"><FoodMark type={t as FoodType} /> {n}</p>
            <div className="mt-1 flex items-center justify-between text-xs"><span className="tabular-nums">{p}</span><span className="rounded-md border border-brand/25 px-2 py-0.5 text-[10px] font-bold text-brand">ADD</span></div>
          </div>
        ))}
      </div>
    ),
  },
  {
    icon: ConciergeBell,
    title: 'Call the waiter',
    text: 'One tap asks for a waiter, water, cutlery or the bill. Staff hear a chime and see the table number.',
    visual: (
      <div className="grid grid-cols-2 gap-2">
        {[[ConciergeBell, 'Waiter'], [ReceiptText, 'Bill'], [GlassWater, 'Water'], [Utensils, 'Cutlery']].map(([I, l], i) => {
          const Icon = I as typeof ChefHat;
          return <span key={l as string} className={cn('flex items-center gap-2 rounded-xl border bg-surface px-3 py-2.5 text-xs font-semibold', i === 1 && 'border-brand/40 bg-brand-tint text-brand')}><Icon className="size-4" /> {l as string}</span>;
        })}
      </div>
    ),
  },
  {
    icon: ChefHat,
    title: 'A kitchen board that keeps up',
    text: 'New orders land in about a second with a sound and a timer, so nothing waits on a ticket.',
    visual: (
      <div className="space-y-2">
        {[['A-124', 'Table 6', '4 min', 'bg-warn'], ['A-125', 'Table 2', '1 min', 'bg-brand']].map(([o, t, m, c]) => (
          <div key={o} className="flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 text-xs">
            <span className={cn('size-2 rounded-full', c)} /><b className="font-semibold">{o}</b><span className="text-soft">{t}</span><span className="ml-auto tabular-nums text-soft">{m}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    icon: ReceiptText,
    title: 'GST bills that add up',
    text: 'CGST, SGST, service charge and offers are worked out for you. Split between cash, UPI and card, then print.',
    visual: (
      <div className="space-y-1.5 font-mono text-[11px]">
        {[['Subtotal', '₹860'], ['CGST 2.5%', '₹21.50'], ['SGST 2.5%', '₹21.50']].map(([l, v]) => <div key={l} className="flex justify-between text-soft"><span>{l}</span><span>{v}</span></div>)}
        <div className="flex justify-between border-t border-dashed pt-1.5 text-xs font-bold"><span>Total</span><span>₹903</span></div>
      </div>
    ),
  },
  {
    icon: BarChart3,
    title: 'Numbers that make sense',
    text: 'Today against yesterday, busy hours and best sellers, with exports for your accountant.',
    visual: (
      <div className="flex h-20 items-end gap-1.5">
        {[30, 45, 38, 60, 52, 78, 92, 70, 84].map((h, i) => <span key={i} className="flex-1 origin-bottom rounded-t-md bg-brand/80 [animation:grow_700ms_var(--ease-fluid)_both]" style={{ height: `${h}%`, animationDelay: `${i * 50}ms`, opacity: 0.45 + i * 0.06 }} />)}
      </div>
    ),
  },
  {
    icon: Sparkles,
    title: 'Made to look like you',
    text: 'Your logo and colour on the menu, plus six printable QR card designs, from a table tent to a round sticker.',
    span: 'lg:col-span-2',
    visual: (
      <div className="flex items-end gap-3">
        <span className="flex h-28 w-20 flex-col items-center justify-center gap-1.5 rounded-lg border bg-white p-2 shadow-xs"><span className="h-1 w-8 rounded-full bg-brand" /><QrCode className="size-9 text-[#1c1917]" /><span className="text-[9px] font-bold text-[#1c1917]">Table 4</span></span>
        <span className="flex h-28 w-20 flex-col items-center justify-start overflow-hidden rounded-lg border bg-white shadow-xs"><span className="h-8 w-full bg-brand" /><span className="-mt-3 rounded bg-white p-0.5"><QrCode className="size-9 text-[#1c1917]" /></span></span>
        <span className="flex h-28 w-20 flex-col items-center justify-center gap-1.5 rounded-lg bg-[#1c1917] p-2 shadow-xs ring-1 ring-brand ring-inset"><span className="font-serif text-xs text-white italic">Spice</span><span className="rounded bg-white p-0.5"><QrCode className="size-8 text-[#1c1917]" /></span></span>
        <span className="grid size-20 place-items-center rounded-full border-4 border-brand bg-white shadow-xs"><QrCode className="size-8 text-[#1c1917]" /></span>
      </div>
    ),
  },
  {
    icon: Users,
    title: 'A login for everyone',
    text: 'Owners, managers, cashiers, waiters and chefs each see their own work, and nothing else.',
    visual: (
      <div className="flex flex-wrap gap-2">
        {[['Owner', 'bg-brand text-on-brand'], ['Manager', 'bg-ink text-surface'], ['Cashier', 'bg-good-tint text-good'], ['Waiter', 'bg-warn-tint text-warn'], ['Chef', 'bg-sunken']].map(([r, c]) => (
          <span key={r} className={cn('flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-xs font-semibold', c)}>
            <span className="grid size-6 place-items-center rounded-full bg-white/80 text-[10px] text-[#1c1917]">{r[0]}</span> {r}
          </span>
        ))}
      </div>
    ),
  },
];

const STEPS = [
  { title: 'Add your menu', text: 'Type it in or copy from a sheet. Add photos, prices and sizes; crop each photo right in the browser.' },
  { title: 'Print your QR cards', text: 'Pick a design, add your Wi-Fi if you like, and print one card for every table.' },
  { title: 'Open for orders', text: 'Guests scan and order. The kitchen, waiters and cashier all see the same order at once.' },
];

const PEOPLE = [
  { icon: Smartphone, who: 'Guests', what: 'Scan, read the menu in English or Hindi, order, call a waiter and follow the order.' },
  { icon: UserRound, who: 'Waiters', what: 'See which tables need them, take orders on any phone and know when food is ready.' },
  { icon: ChefHat, who: 'Kitchen', what: 'Every order on one board with a sound, a timer and totals by dish.' },
  { icon: ReceiptText, who: 'Cashiers', what: 'GST worked out, bills split between cash, UPI and card, receipts printed.' },
  { icon: BarChart3, who: 'Owners', what: 'Sales, busy hours and best sellers on one page, with exports.' },
];

const QUESTIONS = [
  { q: 'Do guests need to install an app?', a: 'No. They scan the code on the table and the menu opens in their browser.' },
  { q: 'Which devices does it work on?', a: 'Any phone, tablet or computer with a modern browser. Many kitchens use an old tablet or a TV with a laptop.' },
  { q: 'Do you take a share of my sales?', a: 'Never. You pay a flat monthly or yearly price. UPI payments go straight to your own UPI ID.' },
  { q: 'Can I try it before paying?', a: 'Yes. Paid plans start with a free trial and there is a free plan with no end date. No card needed.' },
];

export default function Home() {
  return (
    <>
      <section className="relative isolate overflow-hidden pb-24 sm:pb-40">
        <div className="absolute inset-0 -z-10 bg-grid opacity-60" aria-hidden />
        <div className="absolute -top-48 left-1/2 -z-10 h-[42rem] w-[80rem] -translate-x-1/2 bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--brand-glow)_24%,transparent),transparent)]" aria-hidden />
        <div className="absolute top-72 -right-48 -z-10 size-[34rem] bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--chart-2)_14%,transparent),transparent)]" aria-hidden />
        <div className="absolute top-96 -left-48 -z-10 size-[30rem] bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--chart-3)_12%,transparent),transparent)]" aria-hidden />

        <div className="mx-auto max-w-6xl px-4 pt-14 text-center sm:px-6 sm:pt-20">
          <a href="#features" className="group inline-flex animate-up items-center gap-2 rounded-full border bg-surface/80 py-1 pr-3 pl-1 text-sm shadow-xs backdrop-blur transition-colors hover:border-brand/40">
            <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-on-brand">New</span>
            Guests can now call a waiter from the table
            <ArrowRight className="size-3.5 text-soft transition-transform group-hover:translate-x-0.5" />
          </a>
          <h1 className="mx-auto mt-7 max-w-4xl animate-up text-[2.6rem] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance [animation-delay:60ms] sm:text-6xl lg:text-7xl">
            The calm way to run a <Accent><span className="text-gradient pr-1">busy</span></Accent> restaurant
          </h1>
          <p className="mx-auto mt-6 max-w-2xl animate-up text-lg text-pretty text-soft [animation-delay:120ms] sm:text-xl">
            Guests scan and order, the kitchen sees it in a second, waiters are called to the right table, and GST bills add up themselves. One flat price, zero commission.
          </p>
          <div className="mt-9 flex animate-up flex-wrap justify-center gap-3 [animation-delay:180ms]">
            <Link to="/register" className={buttonClass('primary', 'lg', 'h-12 px-6 text-base')}>Start free <ArrowRight /></Link>
            <a href="#demo" className={buttonClass('secondary', 'lg', 'h-12 px-6 text-base')}>Try the live demo</a>
          </div>
          <ul className="mt-6 flex animate-up flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-soft [animation-delay:240ms]">
            {['No card needed', 'Ready in an afternoon', 'Works on the phones you have'].map((t) => <li key={t} className="flex items-center gap-1.5"><Check className="size-4 text-good" /> {t}</li>)}
          </ul>
          <p className="sr-only">Pictured: the RasoiOS dashboard with today's sales, a floor of tables and a guest's phone showing the QR menu.</p>
        </div>
        <div className="animate-up px-4 [animation-delay:300ms] sm:px-6">
          <ProductShot />
        </div>
      </section>

      <section className="border-y bg-surface/70">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 divide-line px-4 sm:px-6 lg:grid-cols-4 lg:divide-x">
          {FACTS.map((f) => (
            <div key={f.label} className="px-4 py-8 text-center">
              <dt className="sr-only">{f.label}</dt>
              <dd className="font-display text-4xl font-extrabold tracking-tight">{f.value}</dd>
              <dd className="mt-1 text-sm text-soft">{f.label}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24 sm:px-6">
        <SectionHead center eyebrow="Everything in one place" title={<>From the first scan to the <Accent>last receipt</Accent></>}>
          One order, seen by the guest, the kitchen, the waiter and the cashier at the same moment.
        </SectionHead>
        <div className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {BENTO.map((b) => (
            <article key={b.title} className={cn('group lift flex flex-col overflow-hidden rounded-3xl border bg-surface p-6 shadow-xs', b.span)}>
              <span className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand transition-transform duration-300 group-hover:scale-110 [&_svg]:size-5"><b.icon /></span>
              <h3 className="mt-4 text-lg font-bold">{b.title}</h3>
              <p className="mt-1.5 mb-6 text-soft">{b.text}</p>
              <Visual className="mt-auto">{b.visual}</Visual>
            </article>
          ))}
        </div>
        <Link to="/features" className="mt-8 inline-flex items-center gap-2 font-medium text-brand hover:underline">See every feature <ArrowRight className="size-4" /></Link>
      </section>

      <section id="demo" className="scroll-mt-20 border-y bg-linear-to-b from-sunken/60 to-canvas">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHead eyebrow="Try it here" title={<>Add a dish. Watch it <Accent>move</Accent>.</>}>
            This is the real ordering, kitchen and billing code. Tap Add on the phone and see the kitchen ticket and the GST bill update at once.
          </SectionHead>
          <TryIt />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <SectionHead center eyebrow="How it works" title="Open for QR orders in three steps" />
        <ol className="relative mt-14 grid gap-8 md:grid-cols-3">
          <span className="absolute top-6 right-[16%] left-[16%] hidden h-px bg-linear-to-r from-transparent via-line-strong to-transparent md:block" aria-hidden />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative text-center">
              <span className="relative mx-auto grid size-12 place-items-center rounded-2xl border bg-surface font-display text-lg font-bold text-brand shadow-sm">{i + 1}</span>
              <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-soft">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y bg-surface/70">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
          <SectionHead eyebrow="For the whole team" title="Everyone sees what they need, and nothing more" />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {PEOPLE.map((p) => (
              <div key={p.who} className="rounded-2xl border bg-canvas/60 p-5">
                <p.icon className="size-5 text-brand" />
                <h3 className="mt-3 font-bold">{p.who}</h3>
                <p className="mt-1 text-sm text-soft">{p.what}</p>
              </div>
            ))}
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            {[
              { icon: Wallet, title: 'UPI money goes straight to you', text: 'Guests pay your own UPI ID with the exact amount filled in. RasoiOS never holds the money, and a bill is marked paid only after your cashier checks it.' },
              { icon: ShieldCheck, title: 'Your data stays yours', text: 'Each restaurant is kept apart inside the database. Download everything whenever you like. If a plan ends, nothing is deleted.' },
            ].map((x) => (
              <div key={x.title} className="flex gap-4 rounded-2xl border bg-surface p-6 shadow-xs">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-good-tint text-good"><x.icon className="size-5" /></span>
                <div>
                  <h3 className="font-bold">{x.title}</h3>
                  <p className="mt-1 text-soft">{x.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-24 sm:px-6">
        <SectionHead center eyebrow="Questions" title="Good to know" />
        <Faq items={QUESTIONS} />
        <p className="mt-6 text-center text-soft">
          Questions about plans? See <Link to="/pricing" className="font-medium text-brand hover:underline">pricing</Link>.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="relative isolate overflow-hidden rounded-[2rem] bg-[#1a1512] px-6 py-16 text-center text-white sm:px-12">
          <div className="absolute inset-0 -z-10 [background-image:linear-gradient(to_right,rgb(255_255_255/0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:40px_40px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" aria-hidden />
          <div className="absolute -top-32 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-brand-glow/30 blur-3xl" aria-hidden />
          <LogoMark className="mx-auto size-12" />
          <h2 className="mx-auto mt-6 max-w-2xl text-3xl font-bold tracking-tight text-balance sm:text-5xl">
            Tonight's service could be your <span className="font-serif font-normal italic">easiest</span> yet
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-white/70">Set up your menu and tables this afternoon. Your first QR order can come in this evening.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/register" className={buttonClass('primary', 'lg', 'h-12 px-6 text-base')}>Start free <ArrowRight /></Link>
            <Link to="/pricing" className={buttonClass('ghost', 'lg', 'h-12 px-6 text-base text-white hover:bg-white/10 hover:text-white')}>See plans</Link>
          </div>
        </div>
      </section>
    </>
  );
}
