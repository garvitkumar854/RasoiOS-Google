import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { formatInr, calculateLineTotalInr } from '../../packages/shared/src/money';
import { MenuCategory, MenuItem, Order, RestaurantTable } from '../../packages/shared/src/types';
import { AlertBanner, Button, Input, Modal, Panel, StatusLabel, ThemeToggleButton } from '../components/ui';
import { apiRequest } from '../lib/api';
import { Link } from '../lib/router';

interface QrMenuPayload {
  restaurant: {
    id: string;
    slug: string;
    name: string;
    description: string;
    city: string;
    logoDataUrl: string;
    currency: string;
  };
  branding: {
    brandAccentHex: string;
    requireGuestPhone: boolean;
    customerMenuNotice: string;
    upiId: string;
    upiQrDataUrl: string;
    gstEnabled: boolean;
    cgstPercent: string;
    sgstPercent: string;
    serviceChargePercent: string;
  };
  table: RestaurantTable;
  categories: MenuCategory[];
  items: MenuItem[];
}

interface CartEntry {
  key: string;
  menuItem: MenuItem;
  variantId: string | null;
  variantName: string | null;
  variantDeltaInr: string;
  addonIds: string[];
  addonNames: string[];
  addonsTotalInr: string;
  quantity: number;
  notes: string;
}

export function CustomerQrPage({ slug, token }: { slug: string; token: string }) {
  const [data, setData] = useState<QrMenuPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [activeCat, setActiveCat] = useState<string>('ALL');
  const [vegOnly, setVegOnly] = useState(false);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [itemNote, setItemNote] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => `qr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [submitting, setSubmitting] = useState(false);
  const [activeOrder, setActiveOrder] = useState<{
    order: Order;
    estimate: { totalPayableInr: string; subtotalInr: string; cgstInr: string; sgstInr: string; serviceChargeInr: string };
    paymentStatus: string;
    upiNoticeSent: boolean;
  } | null>(null);

  useEffect(() => {
    setErr(null);
    apiRequest<QrMenuPayload>(`/public/r/${encodeURIComponent(slug)}/table/${encodeURIComponent(token)}`)
      .then((res) => setData(res))
      .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to load table menu'));
  }, [slug, token]);

  useEffect(() => {
    if (!activeOrder) return;
    const timer = setInterval(() => {
      apiRequest<{
        order: Order;
        bill: { paymentStatus: string } | null;
        estimate: { totalPayableInr: string; subtotalInr: string; cgstInr: string; sgstInr: string; serviceChargeInr: string };
      }>(`/public/r/${encodeURIComponent(slug)}/orders/${activeOrder.order.id}?token=${encodeURIComponent(token)}`)
        .then((res) => {
          setActiveOrder((prev) =>
            prev
              ? {
                  ...prev,
                  order: res.order,
                  estimate: res.estimate,
                  paymentStatus: res.bill?.paymentStatus ?? prev.paymentStatus,
                }
              : prev
          );
        })
        .catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [activeOrder?.order.id, slug, token]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    return data.items.filter((i) => {
      if (activeCat !== 'ALL' && i.categoryId !== activeCat) return false;
      if (vegOnly && !i.isVeg) return false;
      return true;
    });
  }, [data, activeCat, vegOnly]);

  const cartSummary = useMemo(() => {
    let count = 0;
    let total = 0;
    for (const c of cart) {
      count += c.quantity;
      const calc = calculateLineTotalInr(c.menuItem.priceInr, c.variantDeltaInr, c.addonsTotalInr, c.quantity);
      total += Number(calc.lineTotalInr);
    }
    return { count, total };
  }, [cart]);

  function openCustomizer(item: MenuItem) {
    setCustomizingItem(item);
    setSelectedVariantId(item.variants[0]?.id ?? null);
    setSelectedAddonIds([]);
    setItemNote('');
  }

  function addCustomizedToCart() {
    if (!customizingItem) return;
    const variant = customizingItem.variants.find((v) => v.id === selectedVariantId) ?? null;
    const addons = customizingItem.addons.filter((a) => selectedAddonIds.includes(a.id));
    const addonsTotal = addons.reduce((acc, a) => acc + Number(a.priceInr), 0).toFixed(2);
    const key = `${customizingItem.id}:${variant?.id ?? 'base'}:${addons.map((a) => a.id).sort().join(',')}:${itemNote.trim()}`;

    setCart((prev) => {
      const idx = prev.findIndex((p) => p.key === key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          key,
          menuItem: customizingItem,
          variantId: variant?.id ?? null,
          variantName: variant?.name ?? null,
          variantDeltaInr: variant?.priceDeltaInr ?? '0.00',
          addonIds: addons.map((a) => a.id),
          addonNames: addons.map((a) => a.name),
          addonsTotalInr: addonsTotal,
          quantity: 1,
          notes: itemNote.trim(),
        },
      ];
    });
    setCustomizingItem(null);
  }

  function updateQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }

  async function submitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);
    setErr(null);
    try {
      const res = await apiRequest<{
        order: Order;
        estimate: { totalPayableInr: string; subtotalInr: string; cgstInr: string; sgstInr: string; serviceChargeInr: string };
      }>(`/public/r/${encodeURIComponent(slug)}/table/${encodeURIComponent(token)}/orders`, {
        method: 'POST',
        body: {
          idempotencyKey,
          guestName,
          guestPhone,
          notes: orderNotes,
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
            variantId: c.variantId,
            addonIds: c.addonIds,
            notes: c.notes,
          })),
        },
      });
      setActiveOrder({
        order: res.order,
        estimate: res.estimate,
        paymentStatus: 'PENDING',
        upiNoticeSent: false,
      });
      setCart([]);
      setCartOpen(false);
      setIdempotencyKey(`qr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to submit order');
    } finally {
      setSubmitting(false);
    }
  }

  async function notifyUpiSubmitted() {
    if (!activeOrder) return;
    await apiRequest(`/public/r/${encodeURIComponent(slug)}/orders/${activeOrder.order.id}/upi-submitted`, {
      method: 'POST',
      body: { token },
    });
    setActiveOrder({ ...activeOrder, upiNoticeSent: true });
  }

  if (err && !data) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex items-center justify-center p-6">
        <Panel className="max-w-md w-full p-6 space-y-4">
          <AlertBanner tone="error" message={err} />
          <Link href="/" className="text-sm font-medium text-[#C2410C] dark:text-[#EA580C] hover:underline">
            Return to RasoiOS
          </Link>
        </Panel>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] p-6 max-w-4xl mx-auto">
        <div className="h-14 rounded-xl bg-[#F3F0EB] dark:bg-[#24211E] animate-pulse mb-4" />
        <div className="h-40 rounded-xl bg-[#F3F0EB] dark:bg-[#24211E] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] text-[#1A1816] dark:text-[#F5F2ED] pb-24">
      {/* Compact Sticky Mobile Header (<= 56px) */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-white/90 dark:bg-[#1B1917]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display text-base font-bold truncate">{data.restaurant.name}</div>
            <div className="text-xs text-[#635D56] dark:text-[#A8A096] truncate font-mono-tabular">
              {data.table.tableNumber} · {data.table.name}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {data.branding.customerMenuNotice && (
          <AlertBanner tone="info" message={data.branding.customerMenuNotice} />
        )}
        {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

        {/* Active Order Tracker & Restaurant UPI QR */}
        {activeOrder && (
          <Panel className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-3">
              <div>
                <div className="text-xs text-[#635D56] dark:text-[#A8A096]">Order Confirmation</div>
                <div className="font-mono-tabular text-lg font-bold">{activeOrder.order.orderNumber}</div>
              </div>
              <div className="text-right">
                <StatusLabel tone={activeOrder.order.status === 'READY' || activeOrder.order.status === 'SERVED' ? 'success' : 'warning'}>
                  Kitchen: {activeOrder.order.status}
                </StatusLabel>
                <div className="text-xs text-[#635D56] dark:text-[#A8A096] mt-0.5">
                  Payment: {activeOrder.paymentStatus}
                </div>
              </div>
            </div>

            <div className="text-sm space-y-1">
              {activeOrder.order.items.map((item) => (
                <div key={item.id} className="flex justify-between">
                  <span>
                    {item.quantity} × {item.itemName} {item.variantName ? `(${item.variantName})` : ''}
                  </span>
                  <span className="font-mono-tabular">{formatInr(item.lineTotalInr)}</span>
                </div>
              ))}
              <div className="pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex justify-between font-semibold">
                <span>Estimated Total (incl. GST)</span>
                <span className="font-mono-tabular">{formatInr(activeOrder.estimate.totalPayableInr)}</span>
              </div>
            </div>

            {(data.branding.upiId || data.branding.upiQrDataUrl) && activeOrder.paymentStatus !== 'PAID' && (
              <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110] space-y-3">
                <div className="text-sm font-semibold">Pay Directly to Restaurant UPI</div>
                {data.branding.upiQrDataUrl && (
                  <img
                    src={data.branding.upiQrDataUrl}
                    alt={`${data.restaurant.name} UPI QR`}
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 object-contain rounded-lg border border-[#E5E0D8] bg-white p-2"
                  />
                )}
                {data.branding.upiId && (
                  <div className="text-xs font-mono-tabular text-[#635D56] dark:text-[#A8A096]">
                    UPI ID: {data.branding.upiId}
                  </div>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={activeOrder.upiNoticeSent}
                  onClick={notifyUpiSubmitted}
                >
                  {activeOrder.upiNoticeSent
                    ? 'Staff Notified — Pending Cashier Verification'
                    : 'I Have Paid via UPI (Notify Cashier)'}
                </Button>
              </div>
            )}
          </Panel>
        )}

        {/* Category & Veg Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCat('ALL')}
              className={`min-h-[44px] px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeCat === 'ALL'
                  ? 'bg-[#1A1816] text-white dark:bg-[#F5F2ED] dark:text-[#121110]'
                  : 'bg-white dark:bg-[#1B1917] border border-[#E5E0D8] dark:border-[#2E2A26]'
              }`}
            >
              All Categories
            </button>
            {data.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCat(cat.id)}
                className={`min-h-[44px] px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeCat === cat.id
                    ? 'bg-[#1A1816] text-white dark:bg-[#F5F2ED] dark:text-[#121110]'
                    : 'bg-white dark:bg-[#1B1917] border border-[#E5E0D8] dark:border-[#2E2A26]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`min-h-[44px] px-4 rounded-lg text-xs font-medium border whitespace-nowrap ${
              vegOnly
                ? 'border-[#15803D] bg-[#F0FDF4] dark:bg-[#052E16]/40 text-[#15803D] dark:text-[#22C55E]'
                : 'border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917]'
            }`}
          >
            {vegOnly ? 'Pure Veg Filter: On' : 'Veg Only'}
          </button>
        </div>

        {/* Menu Grid (Responsive mobile-first -> 2/3 col desktop) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => (
            <Panel key={item.id} className="p-4 flex flex-col justify-between gap-4">
              <div className="flex gap-3">
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#635D56] dark:text-[#A8A096]">
                    <span className={item.isVeg ? 'text-[#15803D] dark:text-[#22C55E] font-medium' : 'text-[#B91C1C] dark:text-[#EF4444] font-medium'}>
                      {item.isVeg ? 'Veg' : 'Non-Veg'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.spiceLevel}</span>
                    {item.isBestseller && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#C2410C] dark:text-[#EA580C] font-medium">Bestseller</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-semibold leading-snug">{item.name}</h3>
                  {item.hindiName && (
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{item.hindiName}</div>
                  )}
                  <p className="text-xs text-[#635D56] dark:text-[#A8A096] line-clamp-2">{item.description}</p>
                </div>
                {item.imageDataUrl ? (
                  <img
                    src={item.imageDataUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-lg object-cover border border-[#E5E0D8] dark:border-[#2E2A26] shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-[#F3F0EB] dark:bg-[#24211E] flex items-center justify-center shrink-0 text-[#635D56] dark:text-[#A8A096]">
                    <UtensilsCrossed className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                <span className="font-mono-tabular text-sm font-bold">{formatInr(item.priceInr)}</span>
                {item.outOfStock ? (
                  <StatusLabel tone="danger">Out of Stock</StatusLabel>
                ) : (
                  <Button size="sm" className="min-h-[44px]" onClick={() => openCustomizer(item)}>
                    <Plus className="w-4 h-4" />
                    Add
                  </Button>
                )}
              </div>
            </Panel>
          ))}
        </div>
      </main>

      {/* Sticky Bottom Cart Bar (<= 15% mobile height) */}
      {cartSummary.count > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 p-3 bg-white/95 dark:bg-[#1B1917]/95 backdrop-blur-md border-t border-[#E5E0D8] dark:border-[#2E2A26]">
          <div className="max-w-5xl mx-auto">
            <Button size="lg" className="w-full h-12 justify-between" onClick={() => setCartOpen(true)}>
              <span className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4" />
                {cartSummary.count} {cartSummary.count === 1 ? 'item' : 'items'} in cart
              </span>
              <span className="font-mono-tabular">{formatInr(cartSummary.total)} · View & Order</span>
            </Button>
          </div>
        </div>
      )}

      {/* Item Customizer Modal */}
      <Modal
        open={Boolean(customizingItem)}
        title={customizingItem?.name || 'Customize Dish'}
        onClose={() => setCustomizingItem(null)}
      >
        {customizingItem && (
          <div className="space-y-4">
            <p className="text-sm text-[#635D56] dark:text-[#A8A096]">{customizingItem.description}</p>
            {customizingItem.variants.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold">Select Portion / Variant</div>
                {customizingItem.variants.map((v) => (
                  <label
                    key={v.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] cursor-pointer min-h-[44px]"
                  >
                    <span className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="variant"
                        checked={selectedVariantId === v.id}
                        onChange={() => setSelectedVariantId(v.id)}
                      />
                      {v.name}
                    </span>
                    <span className="font-mono-tabular text-xs">
                      {Number(v.priceDeltaInr) > 0 ? `+${formatInr(v.priceDeltaInr)}` : 'Included'}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {customizingItem.addons.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold">Optional Add-ons</div>
                {customizingItem.addons.map((a) => (
                  <label
                    key={a.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] cursor-pointer min-h-[44px]"
                  >
                    <span className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedAddonIds.includes(a.id)}
                        onChange={(e) =>
                          setSelectedAddonIds((prev) =>
                            e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)
                          )
                        }
                      />
                      {a.name}
                    </span>
                    <span className="font-mono-tabular text-xs">+{formatInr(a.priceInr)}</span>
                  </label>
                ))}
              </div>
            )}
            <Input
              label="Preparation Notes (Optional)"
              placeholder="e.g., Less spicy, Jain prep"
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
            />
            <Button className="w-full h-11" onClick={addCustomizedToCart}>
              Add to Table Cart
            </Button>
          </div>
        )}
      </Modal>

      {/* Cart Checkout Modal */}
      <Modal open={cartOpen} title={`Table ${data.table.tableNumber} Order`} onClose={() => setCartOpen(false)}>
        <form onSubmit={submitOrder} className="space-y-4">
          <div className="space-y-3">
            {cart.map((c) => {
              const line = calculateLineTotalInr(c.menuItem.priceInr, c.variantDeltaInr, c.addonsTotalInr, c.quantity);
              return (
                <div
                  key={c.key}
                  className="flex items-center justify-between gap-3 py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{c.menuItem.name}</div>
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                      {[c.variantName, ...c.addonNames, c.notes].filter(Boolean).join(' · ') || 'Standard'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(c.key, -1)}
                      className="h-9 w-9 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-tabular text-sm w-5 text-center">{c.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(c.key, 1)}
                      className="h-9 w-9 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-tabular text-sm w-20 text-right">{formatInr(line.lineTotalInr)}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Your Name (Optional)" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
            <Input
              label={data.branding.requireGuestPhone ? 'Mobile Number (Required)' : 'Mobile Number (Optional)'}
              required={data.branding.requireGuestPhone}
              value={guestPhone}
              onChange={(e) => setGuestPhone(e.target.value)}
            />
          </div>
          <Input label="Kitchen Instructions" value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} />
          <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
            Item subtotal: <span className="font-mono-tabular font-semibold">{formatInr(cartSummary.total)}</span> · Applicable GST & service charges calculated by restaurant server upon confirmation.
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? 'Sending to Kitchen...' : 'Place Table Order'}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
