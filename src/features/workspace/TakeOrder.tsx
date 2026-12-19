import { ArrowLeft, Search, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { billTotals } from '../../../shared/money';
import type { DiningTable, FoodType, MenuItem, Order } from '../../../shared/types';
import { AddControl, ItemOptions, TotalRows } from '../../components/order';
import { Badge, Button, Dialog, Empty, ErrorState, FoodMark, Input, PageHeader, Segmented, SkeletonRows, Stepper, Textarea } from '../../components/ui';
import { Cart, describe, linesFromOrder, menuPrice, unitPrice, useCart } from '../../lib/cart';
import { useAction, useAreas, useCategories, useMenuItems, useRestaurant, useTables } from '../../lib/data';
import { cn, inr } from '../../lib/format';
import { useLive } from '../../lib/live';
import { mediaUrl } from '../../lib/media';
import { useWorkspace } from '../../lib/session';
import { rpc } from '../../lib/supabase';
import { Illustration } from '../../components/Illustration';

/** /app/new-order, /app/new-order?table=<id> and /app/new-order?edit=<order id> */
export default function TakeOrder() {
  const [params, setParams] = useSearchParams();
  const items = useMenuItems();
  const tables = useTables();
  const { orders, error } = useLive();
  const failed = items.error ?? tables.error ?? error;
  if (failed) return <ErrorState error={failed} retry={() => location.reload()} />;
  if (!items.data || !tables.data || !orders) return <SkeletonRows rows={6} />;

  const editing = orders.find((o) => o.id === params.get('edit'));
  const table = tables.data.find((t) => t.id === (editing?.table_id ?? params.get('table')));
  if (!editing && !table) return <ChooseTable tables={tables.data} orders={orders} onChoose={(id) => setParams({ table: id })} />;
  return <Pad key={editing?.id ?? table!.id} menu={items.data} table={table} editing={editing} onBack={() => setParams({})} />;
}

function ChooseTable({ tables, orders, onChoose }: { tables: DiningTable[]; orders: Order[]; onChoose: (id: string) => void }) {
  const areas = useAreas();
  const navigate = useNavigate();
  const { can } = useWorkspace();
  const [find, setFind] = useState('');
  const shown = tables.filter((t) => `${t.number} ${t.name}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <>
      <PageHeader title="Choose a table">
        <SearchBox label="Find a table" value={find} onChange={setFind} />
      </PageHeader>
      {!tables.length && (
        <Empty art={<Illustration name="table" />} title="No tables yet" action={can('tables:write') && <Button onClick={() => void navigate('/app/tables')}>Add tables</Button>}>Orders are taken for a table, so add at least one first.</Empty>
      )}
      <div className="space-y-6">
        {areas.data?.map((a) => {
          const list = shown.filter((t) => t.area_id === a.id);
          return (
            list.length > 0 && (
              <section key={a.id}>
                <h2 className="mb-2 text-sm font-medium text-soft">{a.name}</h2>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-7">
                  {list.map((t) => {
                    const open = orders.filter((o) => o.table_id === t.id).length;
                    return (
                      <button key={t.id} onClick={() => onChoose(t.id)} className={cn('flex h-24 flex-col justify-between rounded-xl border bg-surface p-3 text-left hover:border-brand', open > 0 && 'border-warn/40 bg-warn-tint')}>
                        <span className="font-display text-xl font-bold">{t.number}</span>
                        <span className="text-xs text-soft">{open ? `${open} open ${open === 1 ? 'order' : 'orders'}` : `${t.capacity} seats`}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )
          );
        })}
      </div>
    </>
  );
}

export const SearchBox = ({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) => (
  <div className={cn('relative w-full sm:w-64', className)}>
    <Search className="pointer-events-none absolute top-3 left-3 size-4 text-soft" />
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full rounded-lg border bg-surface pr-3 pl-9 text-sm placeholder:text-soft focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25"
    />
  </div>
);

function Pad({ menu, table, editing, onBack }: { menu: MenuItem[]; table?: DiningTable; editing?: Order; onBack: () => void }) {
  const { rid, readOnly } = useWorkspace();
  const navigate = useNavigate();
  const { patch } = useLive();
  const categories = useCategories();
  const cart = useCart(editing ? linesFromOrder(editing.items, menu) : []);
  const [category, setCategory] = useState('');
  const [find, setFind] = useState('');
  const [food, setFood] = useState<'' | FoodType>('');
  const [options, setOptions] = useState<MenuItem | null>(null);
  const [open, setOpen] = useState(false);

  const save = useAction(
    (guest: { guest_name: string; guest_phone: string; notes: string }) =>
      editing ? rpc<Order>('edit_order', { p_order_id: editing.id, p: { ...cart.payload(), notes: guest.notes } }) : rpc<Order>('place_order', { p_rid: rid, p_table_id: table!.id, p: { ...cart.payload(), ...guest } }),
    {
      success: (o) => (editing ? `${o.order_number} updated` : `${o.order_number} sent to the kitchen`),
      onDone: (o) => {
        patch(o);
        cart.clear();
        void navigate(editing ? '/app/orders' : '/app/new-order');
      },
    }
  );

  const text = find.trim().toLowerCase();
  const shown = menu.filter(
    (i) => i.is_available && (text ? `${i.name} ${i.name_hi} ${i.tags.join(' ')}`.toLowerCase().includes(text) : !category || i.category_id === category) && (!food || i.food_type === food)
  );
  const panel = <CartPanel cart={cart} editing={editing} busy={save.isPending} disabled={readOnly} onSave={(g) => save.mutate(g)} />;

  return (
    <div className="lg:grid lg:grid-cols-[1fr_22rem] lg:gap-6">
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="icon" aria-label="Choose another table" onClick={() => (editing ? void navigate('/app/orders') : onBack())}><ArrowLeft /></Button>
          <h1 className="text-2xl font-bold">{editing ? `Edit ${editing.order_number}` : `Table ${table!.number}`}</h1>
          <SearchBox label="Search the menu" value={find} onChange={setFind} className="sm:ml-auto" />
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          <Segmented label="Category" value={category} onChange={setCategory} options={[{ value: '', label: 'All' }, ...(categories.data ?? []).filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name }))]} />
          <Segmented label="Food type" value={food} onChange={setFood} options={[{ value: '', label: 'Any' }, { value: 'VEG', label: 'Veg' }, { value: 'EGG', label: 'Egg' }, { value: 'NON_VEG', label: 'Non-veg' }]} />
        </div>
        {shown.length ? (
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((i) => (
              <div key={i.id} className={cn('flex gap-3 rounded-xl border bg-surface p-3', !i.in_stock && 'opacity-60')}>
                {i.image_path && <img src={mediaUrl(i.image_path, true)!} alt="" loading="lazy" className="size-14 rounded-lg object-cover" />}
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="flex items-start gap-1.5 text-sm leading-snug font-medium"><span className="mt-0.5"><FoodMark type={i.food_type} /></span> {i.name}</p>
                  <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                    <p className="text-sm text-soft tabular-nums">{menuPrice(i)}</p>
                    <AddControl
                      name={i.name}
                      soldOut={!i.in_stock}
                      quantity={cart.quantityOf(i.id)}
                      onAdd={() => (i.variants.length || i.addons.length ? setOptions(i) : cart.add(i))}
                      onRemove={() => cart.removeOne(i.id)}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty art={<Illustration name={menu.length ? 'search' : 'menu'} />} title={menu.length ? 'Nothing matches' : 'The menu is empty'}>{menu.length ? 'Try another word or category.' : 'Add items on the Menu page first.'}</Empty>
        )}
      </div>

      <aside className="sticky top-20 hidden h-fit max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-xl border bg-surface p-4 lg:block">{panel}</aside>
      {cart.count > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 animate-up lg:hidden">
          <Button size="lg" className="w-full justify-between shadow-lg" onClick={() => setOpen(true)}>
            <span className="flex items-center gap-2"><ShoppingBag /> {cart.count} {cart.count === 1 ? 'item' : 'items'}</span>
            <span>Review order</span>
          </Button>
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Order">{panel}</Dialog>
      {options && <ItemOptions item={options} onClose={() => setOptions(null)} onAdd={(o) => cart.add(options, o)} />}
    </div>
  );
}

function CartPanel({ cart, editing, busy, disabled, onSave }: { cart: Cart; editing?: Order; busy: boolean; disabled: boolean; onSave: (g: { guest_name: string; guest_phone: string; notes: string }) => void }) {
  const { data } = useRestaurant();
  const [guest, setGuest] = useState({ guest_name: '', guest_phone: '', notes: editing?.notes ?? '' });
  const set = (k: keyof typeof guest) => (e: { target: { value: string } }) => setGuest({ ...guest, [k]: e.target.value });
  if (!cart.lines.length) return <p className="py-10 text-center text-sm text-soft">Add items from the menu.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(guest);
      }}
    >
      <ul className="divide-y">
        {cart.lines.map((l) => (
          <li key={l.key} className="flex items-center gap-3 py-2.5 first:pt-0">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{l.item.name}</p>
              {describe(l) && <p className="text-xs text-soft">{describe(l)}</p>}
              {l.notes && <p className="text-xs text-warn">Note: {l.notes}</p>}
              <p className="text-soft tabular-nums">{inr(unitPrice(l) * l.quantity)}</p>
            </div>
            <Stepper label={`Quantity of ${l.item.name}`} value={l.quantity} onChange={(n) => cart.setQuantity(l.key, n)} />
          </li>
        ))}
      </ul>
      {!editing && (
        <div className="grid grid-cols-2 gap-3">
          <Input label="Guest name" value={guest.guest_name} onChange={set('guest_name')} maxLength={80} />
          <Input label="Phone" type="tel" value={guest.guest_phone} onChange={set('guest_phone')} maxLength={20} />
        </div>
      )}
      <Textarea label="Note for the kitchen" rows={2} maxLength={300} value={guest.notes} onChange={set('notes')} />
      {data && <TotalRows totals={billTotals(cart.billLines, data.settings)} />}
      {editing?.bill && <Badge tone="warn">The bill will be updated too</Badge>}
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={disabled}>{editing ? 'Save changes' : 'Send to kitchen'}</Button>
    </form>
  );
}
