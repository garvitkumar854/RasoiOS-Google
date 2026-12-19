import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Totals } from '../../shared/money';
import type { BillStatus, OrderLine, OrderStatus } from '../../shared/types';
import { CartItem, CartLine, unitPrice } from '../lib/cart';
import { cn, inr } from '../lib/format';
import { Badge, Button, Dialog, FoodMark, Input, Stepper, Tone } from './ui';

/** Pieces shared by the waiter, kitchen, billing and guest screens. */

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'New', tone: 'brand' },
  ACCEPTED: { label: 'Accepted', tone: 'warn' },
  PREPARING: { label: 'Preparing', tone: 'warn' },
  READY: { label: 'Ready', tone: 'good' },
  SERVED: { label: 'Served', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'bad' },
};

const BILL_STATUS: Record<BillStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Unpaid', tone: 'warn' },
  PARTIAL: { label: 'Part paid', tone: 'warn' },
  PAID: { label: 'Paid', tone: 'good' },
  VOID: { label: 'Void', tone: 'neutral' },
};

export const OrderBadge = ({ status }: { status: OrderStatus }) => <Badge tone={ORDER_STATUS[status].tone}>{ORDER_STATUS[status].label}</Badge>;
export const BillBadge = ({ status }: { status: BillStatus }) => <Badge tone={BILL_STATUS[status].tone}>{BILL_STATUS[status].label}</Badge>;

export const OrderLines = ({ items, prices = true, className }: { items: OrderLine[]; prices?: boolean; className?: string }) => (
  <ul className={cn('space-y-2 text-sm', className)}>
    {items.map((i, n) => (
      <li key={n} className="flex items-start gap-2.5">
        <span className="min-w-6 font-semibold tabular-nums">{i.quantity}×</span>
        <div className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-medium">
            <FoodMark type={i.food_type} /> {i.name}
          </span>
          {(i.variant || i.addons.length > 0) && <p className="text-xs text-soft">{[i.variant, ...i.addons.map((a) => a.name)].filter(Boolean).join(', ')}</p>}
          {i.notes && <p className="mt-0.5 text-xs font-medium text-warn">Note: {i.notes}</p>}
        </div>
        {prices && <span className="tabular-nums">{inr(i.total)}</span>}
      </li>
    ))}
  </ul>
);

export function TotalRows({ totals, offer, cgst, sgst }: { totals: Omit<Totals, 'taxable'>; offer?: string | null; cgst?: number; sgst?: number }) {
  const row = (label: string, value: number, sign = '') => (
    <div className="flex justify-between text-soft">
      <dt>{label}</dt>
      <dd className="tabular-nums">
        {sign}
        {inr(value)}
      </dd>
    </div>
  );
  return (
    <dl className="space-y-1.5 text-sm">
      {row('Subtotal', totals.subtotal)}
      {totals.discount > 0 && row(offer ? `Discount (${offer})` : 'Discount', totals.discount, '−')}
      {totals.service_charge > 0 && row('Service charge', totals.service_charge)}
      {totals.cgst > 0 && row(cgst ? `CGST ${cgst}%` : 'CGST', totals.cgst)}
      {totals.sgst > 0 && row(sgst ? `SGST ${sgst}%` : 'SGST', totals.sgst)}
      <div className="flex justify-between border-t pt-2 text-base font-semibold">
        <dt>Total</dt>
        <dd className="tabular-nums">{inr(totals.total)}</dd>
      </div>
    </dl>
  );
}

const choice = 'flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm has-checked:border-brand has-checked:bg-brand-tint';

/** Choose a size, add-ons and a note before adding an item. */
export function ItemOptions({ item, onAdd, onClose }: { item: CartItem; onAdd: (o: Partial<Omit<CartLine, 'key' | 'item'>>) => void; onClose: () => void }) {
  const [variant_id, setVariant] = useState<string | null>(item.variants[0]?.id ?? null);
  const [addon_ids, setAddons] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);
  const price = unitPrice({ item, variant_id, addon_ids });

  return (
    <Dialog
      open
      onClose={onClose}
      title={item.name}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Stepper label="Quantity" value={quantity} min={1} onChange={setQuantity} />
          <Button
            size="lg"
            className="flex-1"
            onClick={() => {
              onAdd({ variant_id, addon_ids, notes: notes.trim(), quantity });
              onClose();
            }}
          >
            Add · {inr(price * quantity)}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {item.variants.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Choose one</legend>
            <div className="space-y-2">
              {item.variants.map((v) => (
                <label key={v.id} className={choice}>
                  <input type="radio" name="variant" className="accent-brand" checked={variant_id === v.id} onChange={() => setVariant(v.id)} />
                  <span className="flex-1">{v.name}</span>
                  <span className="tabular-nums">{inr(Math.max(0, item.price + v.price_delta))}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {item.addons.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Add-ons</legend>
            <div className="space-y-2">
              {item.addons.map((a) => (
                <label key={a.id} className={choice}>
                  <input
                    type="checkbox"
                    className="accent-brand"
                    checked={addon_ids.includes(a.id)}
                    onChange={(e) => setAddons(e.target.checked ? [...addon_ids, a.id] : addon_ids.filter((x) => x !== a.id))}
                  />
                  <span className="flex-1">{a.name}</span>
                  <span className="tabular-nums">+{inr(a.price)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Input label="Note for the kitchen" placeholder="Less spicy, no onion" maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** "Add" until the item is in the cart, then a − 1 + control. */
export function AddControl({ name, quantity, onAdd, onRemove, soldOut, small }: { name: string; quantity: number; onAdd: () => void; onRemove: () => void; soldOut?: boolean; small?: boolean }) {
  if (soldOut) return <Badge>Sold out</Badge>;
  if (!quantity)
    return (
      <Button variant="secondary" size="sm" className={cn('min-w-20 border-brand/25 bg-surface font-semibold text-brand shadow-sm hover:bg-brand-tint', small && 'h-8 min-w-0 px-2.5')} aria-label={`Add ${name}`} onClick={onAdd}>
        <Plus /> Add
      </Button>
    );
  return <Stepper label={`Quantity of ${name}`} value={quantity} onChange={(n) => (n > quantity ? onAdd() : onRemove())} />;
}
