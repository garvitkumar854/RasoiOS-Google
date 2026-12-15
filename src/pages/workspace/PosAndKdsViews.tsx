import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatInr } from '../../../packages/shared/src/money';
import { MenuCategory, MenuItem, Order, OrderStatus } from '../../../packages/shared/src/types';
import { AlertBanner, Button, EmptyState, Input, Panel, Select, StatusLabel } from '../../components/ui';
import { apiRequest, getInMemoryToken } from '../../lib/api';

export function WaiterPosView() {
  const [tables, setTables] = useState<{ id: string; tableNumber: string; name: string }[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedTableId, setSelectedTableId] = useState('');
  const [activeCat, setActiveCat] = useState('ALL');
  const [cart, setCart] = useState<{ menuItem: MenuItem; variantId: string | null; variantName: string | null; quantity: number; notes: string }[]>([]);
  const [guestName, setGuestName] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ tables: typeof tables }>('/tenant/tables'),
      apiRequest<{ categories: MenuCategory[]; items: MenuItem[] }>('/tenant/menu'),
    ])
      .then(([tRes, mRes]) => {
        setTables(tRes.tables);
        if (tRes.tables[0]) setSelectedTableId(tRes.tables[0].id);
        setCategories(mRes.categories);
        setItems(mRes.items.filter((i) => i.isAvailable && !i.outOfStock));
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to initialize POS'));
  }, []);

  function addItem(item: MenuItem) {
    const defaultVar = item.variants[0] ?? null;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItem.id === item.id && c.variantId === (defaultVar?.id ?? null));
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { menuItem: item, variantId: defaultVar?.id ?? null, variantName: defaultVar?.name ?? null, quantity: 1, notes: '' }];
    });
  }

  async function fireOrderToKitchen(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTableId || cart.length === 0) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await apiRequest<{ order: Order }>('/tenant/orders', {
        method: 'POST',
        body: {
          tableId: selectedTableId,
          idempotencyKey: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          guestName: guestName || 'Dine-In Table',
          notes: orderNotes,
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
            variantId: c.variantId,
            addonIds: [],
            notes: c.notes,
          })),
        },
      });
      setMsg(`Ticket ${res.order.orderNumber} fired to Kitchen Display.`);
      setCart([]);
      setGuestName('');
      setOrderNotes('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Order submission failed');
    }
  }

  const visibleItems = items.filter((i) => activeCat === 'ALL' || i.categoryId === activeCat);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Waiter POS Terminal</h1>
        <p className="text-xs text-[#635D56] dark:text-[#A8A096]">Select table, compose ticket, and fire directly to KDS.</p>
      </div>
      {msg && <AlertBanner tone="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCat('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                activeCat === 'ALL' ? 'bg-[#1A1816] text-white dark:bg-[#F5F2ED] dark:text-[#121110]' : 'bg-white dark:bg-[#1B1917] border border-[#E5E0D8] dark:border-[#2E2A26]'
              }`}
            >
              All Dishes
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCat(c.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                  activeCat === c.id ? 'bg-[#1A1816] text-white dark:bg-[#F5F2ED] dark:text-[#121110]' : 'bg-white dark:bg-[#1B1917] border border-[#E5E0D8] dark:border-[#2E2A26]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => addItem(item)}
                className="text-left p-4 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917] hover:border-[#C2410C] dark:hover:border-[#EA580C] transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm">{item.name}</span>
                  <span className={`text-[11px] font-medium ${item.isVeg ? 'text-[#15803D] dark:text-[#22C55E]' : 'text-[#B91C1C] dark:text-[#EF4444]'}`}>
                    {item.isVeg ? 'Veg' : 'Non-Veg'}
                  </span>
                </div>
                <div className="font-mono-tabular text-xs text-[#635D56] dark:text-[#A8A096]">
                  {formatInr(item.priceInr)}
                </div>
              </button>
            ))}
          </div>
        </div>

        <Panel className="lg:col-span-5 p-5">
          <form onSubmit={fireOrderToKitchen} className="space-y-4">
            <h2 className="text-base font-semibold border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-3">
              Current Table Ticket
            </h2>
            <Select label="Assign Table" value={selectedTableId} onChange={(e) => setSelectedTableId(e.target.value)}>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>{t.tableNumber} · {t.name}</option>
              ))}
            </Select>
            <Input label="Guest Name (Optional)" value={guestName} onChange={(e) => setGuestName(e.target.value)} />

            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#635D56] dark:text-[#A8A096]">
                Tap dishes on the left to build this table ticket.
              </div>
            ) : (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {cart.map((c, idx) => (
                  <div key={`${c.menuItem.id}-${idx}`} className="p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{c.menuItem.name}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity - 1 } : x)).filter((x) => x.quantity > 0)
                            )
                          }
                          className="h-7 w-7 rounded border border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-center"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono-tabular text-xs w-5 text-center">{c.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x)))
                          }
                          className="h-7 w-7 rounded border border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Item kitchen note..."
                      value={c.notes}
                      onChange={(e) =>
                        setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, notes: e.target.value } : x)))
                      }
                      className="w-full h-8 px-2.5 text-xs rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110]"
                    />
                  </div>
                ))}
              </div>
            )}

            <Input label="Order Notes" value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} />
            <Button type="submit" size="lg" className="w-full" disabled={cart.length === 0}>
              Submit Order to Kitchen
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}

export function OrdersListView() {
  const [orders, setOrders] = useState<(Order & { bill?: { id: string; billNumber: string; totalPayableInr: string; paymentStatus: string } | null })[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const res = await apiRequest<{ orders: typeof orders }>(`/tenant/orders?status=${filter}`);
    setOrders(res.orders);
  }

  useEffect(() => {
    load();
  }, [filter]);

  async function createBill(orderId: string) {
    setErr(null);
    try {
      const bill = await apiRequest<{ billNumber: string }>('/tenant/bills', {
        method: 'POST',
        body: { orderId },
      });
      setMsg(`Generated GST invoice ${bill.billNumber}. Open Billing to record payment.`);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to generate bill');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold">Orders & Floor Queue</h1>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F0EB] dark:bg-[#24211E] border border-[#E5E0D8] dark:border-[#2E2A26] overflow-x-auto">
          {['ALL', 'PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                filter === st ? 'bg-white dark:bg-[#1B1917] shadow-xs' : 'text-[#635D56] dark:text-[#A8A096]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {msg && <AlertBanner tone="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

      {orders.length === 0 ? (
        <EmptyState title="No orders matching filter" description="Customer QR orders and Waiter POS tickets appear here." />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <tr>
                <th className="p-4">Order</th>
                <th className="p-4">Table & Guest</th>
                <th className="p-4">Items</th>
                <th className="p-4">Kitchen</th>
                <th className="p-4">Billing</th>
                <th className="p-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-4">
                    <div className="font-mono-tabular font-semibold">{o.orderNumber}</div>
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{o.source}</div>
                  </td>
                  <td className="p-4">
                    <div>{o.tableLabel}</div>
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{o.guestName}</div>
                  </td>
                  <td className="p-4 text-xs">
                    {o.items.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')}
                  </td>
                  <td className="p-4">
                    <StatusLabel tone={o.status === 'READY' || o.status === 'SERVED' ? 'success' : 'warning'}>
                      {o.status}
                    </StatusLabel>
                  </td>
                  <td className="p-4 text-xs">
                    {o.bill ? (
                      <div>
                        <div className="font-mono-tabular font-semibold">{formatInr(o.bill.totalPayableInr)}</div>
                        <StatusLabel tone={o.bill.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                          {o.bill.paymentStatus}
                        </StatusLabel>
                      </div>
                    ) : (
                      <span className="text-[#635D56] dark:text-[#A8A096]">Unbilled</span>
                    )}
                  </td>
                  <td className="p-4 text-right">
                    {!o.bill && o.status !== OrderStatus.CANCELLED && (
                      <Button size="sm" variant="secondary" onClick={() => createBill(o.id)}>
                        Generate Bill
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}

export function KitchenDisplayView() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [syncMode, setSyncMode] = useState<'stream' | 'polling' | 'connecting'>('connecting');
  const [err, setErr] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  async function loadOrders() {
    try {
      const res = await apiRequest<{ orders: Order[] }>('/tenant/orders');
      setOrders(res.orders.filter((o) => ![OrderStatus.SERVED, OrderStatus.CANCELLED].includes(o.status)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load kitchen board');
    }
  }

  useEffect(() => {
    loadOrders();
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const startPollingFallback = () => {
      setSyncMode('polling');
      if (!pollTimer) {
        pollTimer = setInterval(() => {
          loadOrders();
        }, 4000);
      }
    };

    const token = getInMemoryToken();
    const streamUrl = token
      ? `/api/tenant/kds/stream?token=${encodeURIComponent(token)}`
      : '/api/tenant/kds/stream';
    const es = new EventSource(streamUrl, { withCredentials: true });
    es.onopen = () => setSyncMode('stream');
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as { type?: string };
        if (parsed.type === 'POLL_FALLBACK') {
          es.close();
          startPollingFallback();
          return;
        }
      } catch {
        // Ignore malformed frame
      }
      setSyncMode('stream');
      loadOrders();
    };
    es.onerror = () => {
      es.close();
      startPollingFallback();
    };

    return () => {
      clearInterval(tick);
      if (pollTimer) clearInterval(pollTimer);
      es.close();
    };
  }, []);

  async function transition(orderId: string, status: OrderStatus) {
    setErr(null);
    try {
      await apiRequest(`/tenant/orders/${orderId}/status`, { method: 'PATCH', body: { status } });
      loadOrders();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to update ticket status');
    }
  }

  function formatAge(iso: string) {
    const secs = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Kitchen Display System (KDS)</h1>
          <div className="text-xs text-[#635D56] dark:text-[#A8A096] flex items-center gap-2 mt-0.5">
            <span
              className={`w-2 h-2 rounded-full ${syncMode === 'stream' || syncMode === 'polling' ? 'bg-[#15803D]' : 'bg-[#B45309]'}`}
              aria-hidden="true"
            />
            <span>
              {syncMode === 'stream'
                ? 'Live tenant order stream connected'
                : syncMode === 'polling'
                  ? 'Auto-syncing kitchen orders every 4s'
                  : 'Connecting to kitchen stream...'}
            </span>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={loadOrders}>Sync Tickets</Button>
      </div>

      {err && <AlertBanner tone="error" message={err} />}

      {orders.length === 0 ? (
        <EmptyState
          title="Kitchen queue is clear"
          description="Incoming customer QR orders and Waiter POS tickets appear here automatically."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {orders.map((o) => (
            <Panel key={o.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-3">
                  <div>
                    <div className="font-mono-tabular text-xl font-bold">{o.orderNumber}</div>
                    <div className="text-sm font-medium">{o.tableLabel} · {o.source}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-tabular text-base font-bold text-[#C2410C] dark:text-[#EA580C]">
                      {formatAge(o.createdAt)}
                    </div>
                    <StatusLabel tone={o.status === OrderStatus.READY ? 'success' : 'warning'}>
                      {o.status}
                    </StatusLabel>
                  </div>
                </div>

                <ul className="space-y-2.5">
                  {o.items.map((item) => (
                    <li key={item.id} className="text-base leading-snug">
                      <span className="font-mono-tabular font-bold mr-2">{item.quantity}×</span>
                      <span className="font-semibold">{item.itemName}</span>
                      {item.variantName && (
                        <span className="text-xs text-[#635D56] dark:text-[#A8A096] ml-1.5">({item.variantName})</span>
                      )}
                      {item.addons.length > 0 && (
                        <div className="text-xs text-[#635D56] dark:text-[#A8A096] pl-6">
                          + {item.addons.map((a) => a.name).join(', ')}
                        </div>
                      )}
                      {item.notes && (
                        <div className="text-xs font-medium text-[#B45309] dark:text-[#F59E0B] pl-6">
                          Note: {item.notes}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>

                {o.notes && (
                  <div className="p-2.5 rounded-lg bg-[#F3F0EB] dark:bg-[#24211E] text-xs font-medium">
                    Order Note: {o.notes}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                {o.status === OrderStatus.PENDING && (
                  <Button className="col-span-2 h-11" onClick={() => transition(o.id, OrderStatus.ACCEPTED)}>
                    Accept Ticket
                  </Button>
                )}
                {(o.status === OrderStatus.PENDING || o.status === OrderStatus.ACCEPTED) && (
                  <Button
                    variant="secondary"
                    className="col-span-2 h-11"
                    onClick={() => transition(o.id, OrderStatus.PREPARING)}
                  >
                    Start Preparing
                  </Button>
                )}
                {o.status === OrderStatus.PREPARING && (
                  <Button className="col-span-2 h-11" onClick={() => transition(o.id, OrderStatus.READY)}>
                    Mark Ready for Pickup
                  </Button>
                )}
                {o.status === OrderStatus.READY && (
                  <Button className="col-span-2 h-11" onClick={() => transition(o.id, OrderStatus.SERVED)}>
                    Complete / Served
                  </Button>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
