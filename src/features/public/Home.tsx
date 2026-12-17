import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { billTotals, inr } from '../../../shared/money';
import type { FoodType, OrderLine } from '../../../shared/types';
import { AddControl, OrderLines, TotalRows } from '../../components/order';
import { Badge, buttonClass, FoodMark } from '../../components/ui';
import { CartItem, useCart } from '../../lib/cart';

const dish = (id: string, name: string, price: number, food_type: FoodType): CartItem => ({ id, name, price, food_type, category_id: 'x', variants: [], addons: [] });
const DISHES = [dish('1', 'Paneer Tikka', 260, 'VEG'), dish('2', 'Dal Makhani', 240, 'VEG'), dish('3', 'Chicken Biryani', 340, 'NON_VEG'), dish('4', 'Butter Naan', 60, 'VEG')];
const GST = { gst_enabled: true, cgst_percent: 2.5, sgst_percent: 2.5, service_charge_percent: 0 };

/** The real ordering, kitchen and billing pieces, wired together so visitors can try the idea. */
function TryIt() {
  const cart = useCart([{ key: '1||', item: DISHES[0], variant_id: null, addon_ids: [], notes: '', quantity: 1 }]);
  const items: OrderLine[] = cart.lines.map((l) => ({ menu_item_id: l.item.id, category_id: 'x', name: l.item.name, food_type: l.item.food_type, quantity: l.quantity, unit_price: l.item.price, variant: null, addons: [], total: l.item.price * l.quantity, notes: '' }));
  return (
    <div className="grid gap-4 sm:grid-cols-[1.15fr_1fr]">
      <div className="rounded-[1.75rem] border-[6px] border-ink/85 bg-surface p-4 dark:border-line">
        <p className="text-xs text-soft">Guest's phone</p>
        <p className="font-display text-lg font-bold">Table 4</p>
        <ul className="mt-2 divide-y">
          {DISHES.map((d) => (
            <li key={d.id} className="flex min-h-16 items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium"><FoodMark type={d.food_type} /> {d.name}</p>
                <p className="text-sm text-soft">{inr(d.price)}</p>
              </div>
              <AddControl name={d.name} quantity={cart.quantityOf(d.id)} onAdd={() => cart.add(d)} onRemove={() => cart.removeOne(d.id)} />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex-1 rounded-2xl border bg-surface p-4">
          <p className="mb-3 flex items-center justify-between text-xs text-soft">Kitchen {items.length > 0 && <Badge tone="brand">New</Badge>}</p>
          {items.length ? <OrderLines items={items} prices={false} /> : <p className="text-sm text-soft">Add a dish on the phone.</p>}
        </div>
        <div className="rounded-2xl border bg-surface p-4">
          <p className="mb-3 text-xs text-soft">Cashier</p>
          <TotalRows totals={billTotals(cart.billLines, GST)} cgst={2.5} sgst={2.5} />
        </div>
      </div>
    </div>
  );
}

const PEOPLE = [
  { who: 'Guests', what: 'Scan the code on the table, read the menu in English or Hindi, order and follow the order. No app to install.' },
  { who: 'Waiters', what: 'See which tables are busy, take an order on any phone and know the moment food is ready.' },
  { who: 'Kitchen', what: 'Every order appears on one board with a sound and a timer. Cooks can also see totals by dish.' },
  { who: 'Cashiers', what: 'CGST and SGST are worked out for you. Split a bill between cash, UPI and card, then print a receipt.' },
  { who: 'Owners', what: 'Sales, busy hours and best sellers on one page, with exports for your accountant.' },
];

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:py-20">
        <div>
          <h1 className="text-4xl leading-[1.08] font-bold tracking-tight sm:text-5xl">Guests scan, the kitchen cooks, the bill is ready.</h1>
          <p className="mt-5 max-w-md text-lg text-soft">RasoiOS connects your tables, kitchen and cash counter, with GST billing built in. You pay a flat price and no commission on orders.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className={buttonClass('primary', 'lg')}>Create an account</Link>
            <Link to="/pricing" className={buttonClass('secondary', 'lg')}>See prices</Link>
          </div>
          <p className="mt-4 text-sm text-soft">Paid plans start with a free trial. No card needed.</p>
        </div>
        <div>
          <TryIt />
          <p className="mt-3 text-center text-sm text-soft">Try it: add a dish and watch the kitchen and the bill.</p>
        </div>
      </section>

      <section className="border-y bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="max-w-lg text-3xl font-bold">One order, seen by everyone who needs it</h2>
          <dl className="mt-10 divide-y border-y">
            {PEOPLE.map((p) => (
              <div key={p.who} className="grid gap-1 py-5 sm:grid-cols-[12rem_1fr]">
                <dt className="font-display text-lg font-semibold">{p.who}</dt>
                <dd className="max-w-2xl text-soft">{p.what}</dd>
              </div>
            ))}
          </dl>
          <Link to="/features" className="mt-8 inline-flex items-center gap-2 font-medium text-brand hover:underline">All features <ArrowRight className="size-4" /></Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold">UPI money goes straight to you</h2>
          <p className="mt-3 text-soft">Guests pay your own UPI ID with the exact amount filled in. RasoiOS never holds the money. A bill is marked as paid only after your cashier checks it.</p>
        </div>
        <div>
          <h2 className="text-2xl font-bold">Your data stays yours</h2>
          <p className="mt-3 text-soft">Download your menu, customers, orders and bills whenever you like. If a plan ends, nothing is deleted: you can still open, export and back up everything.</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-brand-tint p-8 sm:p-12">
          <h2 className="max-w-md text-3xl font-bold">Set up your menu and tables today</h2>
          <Link to="/register" className={buttonClass('primary', 'lg')}>Create an account</Link>
        </div>
      </section>
    </>
  );
}
