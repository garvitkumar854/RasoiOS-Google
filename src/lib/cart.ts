import { useRef, useState } from 'react';
import { inr } from '../../shared/money';
import type { MenuItem, OrderLine } from '../../shared/types';

export type CartItem = Pick<MenuItem, 'id' | 'category_id' | 'name' | 'price' | 'food_type' | 'variants' | 'addons'>;

export interface CartLine {
  key: string;
  item: CartItem;
  variant_id: string | null;
  addon_ids: string[];
  notes: string;
  quantity: number;
}

/** For display only. The database works out the real price when the order is placed. */
export function unitPrice(l: Pick<CartLine, 'item' | 'variant_id' | 'addon_ids'>): number {
  const variant = l.item.variants.find((v) => v.id === l.variant_id)?.price_delta ?? 0;
  const addons = l.item.addons.filter((a) => l.addon_ids.includes(a.id)).reduce((sum, a) => sum + a.price, 0);
  return Math.max(0, l.item.price + variant + addons);
}

/** What to print on a menu: the cheapest size, with 'from' when sizes cost different amounts. */
export function menuPrice(item: Pick<MenuItem, 'price' | 'variants'>): string {
  const prices = item.variants.length ? item.variants.map((v) => Math.max(0, item.price + v.price_delta)) : [item.price];
  const low = Math.min(...prices);
  return `${Math.max(...prices) > low ? 'from ' : ''}${inr(low)}`;
}

export const describe = (l: Pick<CartLine, 'item' | 'variant_id' | 'addon_ids'>) =>
  [l.item.variants.find((v) => v.id === l.variant_id)?.name, ...l.item.addons.filter((a) => l.addon_ids.includes(a.id)).map((a) => a.name)].filter(Boolean).join(', ');

/** The cart shared by the waiter screen and the guest menu. */
export function useCart(initial: CartLine[] = []) {
  const [lines, setLines] = useState(initial);
  // The same key is sent on every retry of one order, so a slow network can never create it twice.
  const orderKey = useRef(crypto.randomUUID());

  return {
    lines,
    count: lines.reduce((n, l) => n + l.quantity, 0),
    billLines: lines.map((l) => ({ category_id: l.item.category_id, total: unitPrice(l) * l.quantity })),
    quantityOf: (itemId: string) => lines.filter((l) => l.item.id === itemId).reduce((n, l) => n + l.quantity, 0),
    add(item: CartItem, options: Partial<Omit<CartLine, 'key' | 'item'>> = {}) {
      const line = { item, variant_id: null, addon_ids: [], notes: '', quantity: 1, ...options };
      const key = [item.id, line.variant_id, [...line.addon_ids].sort().join('+'), line.notes].join('|');
      setLines((all) =>
        all.some((l) => l.key === key) ? all.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, l.quantity + line.quantity) } : l)) : [...all, { ...line, key }]
      );
    },
    setQuantity: (key: string, quantity: number) => setLines((all) => (quantity < 1 ? all.filter((l) => l.key !== key) : all.map((l) => (l.key === key ? { ...l, quantity } : l)))),
    /** Takes one off the most recently added line of an item. */
    removeOne(itemId: string) {
      setLines((all) => {
        const last = all.findLast((l) => l.item.id === itemId);
        return last ? (last.quantity > 1 ? all.map((l) => (l === last ? { ...l, quantity: l.quantity - 1 } : l)) : all.filter((l) => l !== last)) : all;
      });
    },
    clear() {
      setLines([]);
      orderKey.current = crypto.randomUUID();
    },
    payload: () => ({
      idempotency_key: orderKey.current,
      items: lines.map((l) => ({ menu_item_id: l.item.id, quantity: l.quantity, variant_id: l.variant_id, addon_ids: l.addon_ids, notes: l.notes })),
    }),
  };
}

export type Cart = ReturnType<typeof useCart>;

/** Rebuilds cart lines from a saved order so it can be edited. Items no longer on the menu are left out. */
export function linesFromOrder(items: OrderLine[], menu: MenuItem[]): CartLine[] {
  return items.flatMap((i, n) => {
    const item = menu.find((m) => m.id === i.menu_item_id);
    if (!item) return [];
    return {
      key: `saved-${n}`,
      item,
      variant_id: item.variants.find((v) => v.name === i.variant)?.id ?? null,
      addon_ids: item.addons.filter((a) => i.addons.some((x) => x.name === a.name)).map((a) => a.id),
      notes: i.notes,
      quantity: i.quantity,
    };
  });
}
