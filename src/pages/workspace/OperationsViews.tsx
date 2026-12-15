import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Plus, Printer, RefreshCw, Trash2 } from 'lucide-react';
import { formatInr } from '../../../packages/shared/src/money';
import { MenuCategory, MenuItem, Order, SpiceLevel } from '../../../packages/shared/src/types';
import { AlertBanner, Button, EmptyState, Input, Modal, Panel, Select, StatusLabel, TableSkeleton } from '../../components/ui';
import { apiRequest } from '../../lib/api';
import { Link } from '../../lib/router';

export function DashboardView() {
  const [data, setData] = useState<{
    restaurant: { name: string; slug: string; city: string; timezone: string };
    metrics: {
      todaysOrdersCount: number;
      todaysRevenueInr: string;
      totalCollectedInr: string;
      openTablesCount: number;
      totalTablesCount: number;
      byStatus: Record<string, number>;
    };
    paymentSummary: { cash: string; upi: string; card: string };
    recentOrders: Order[];
    recentActivity: { id: string; action: string; createdAt: string }[];
    subscription: { status: string; renewsAt: string | null } | null;
    plan: { name: string } | null;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<NonNullable<typeof data>>('/tenant/dashboard')
      .then(setData)
      .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to load dashboard'));
  }, []);

  if (err) return <AlertBanner tone="error" message={err} />;
  if (!data) return <TableSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{data.restaurant.name} Operations</h1>
          <div className="text-xs text-[#635D56] dark:text-[#A8A096] flex items-center gap-2 mt-0.5">
            <span>{data.restaurant.city}</span>
            <span aria-hidden="true">·</span>
            <span>{data.restaurant.timezone}</span>
            <span aria-hidden="true">·</span>
            <span>{data.plan?.name} ({data.subscription?.status})</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/app/pos">
            <Button size="sm">Open Waiter POS</Button>
          </Link>
          <Link href="/app/kitchen">
            <Button size="sm" variant="secondary">Kitchen Display</Button>
          </Link>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ["Today's Orders", String(data.metrics.todaysOrdersCount)],
          ["Today's Paid Revenue", formatInr(data.metrics.todaysRevenueInr)],
          ['Pending / Preparing', `${data.metrics.byStatus.pending ?? 0} / ${data.metrics.byStatus.preparing ?? 0}`],
          ['Ready to Serve', String(data.metrics.byStatus.ready ?? 0)],
          ['Open Tables', `${data.metrics.openTablesCount} / ${data.metrics.totalTablesCount}`],
        ].map(([label, value]) => (
          <Panel key={label} className="p-4">
            <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{label}</div>
            <div className="font-mono-tabular text-xl font-bold mt-1">{value}</div>
          </Panel>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="lg:col-span-2 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent Table & Waiter Orders</h2>
            <Link href="/app/orders" className="text-xs font-medium text-[#C2410C] dark:text-[#EA580C] hover:underline">
              View All Orders
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <EmptyState title="No orders yet" description="Scan a table QR or open Waiter POS to place your first order." />
          ) : (
            <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
              {data.recentOrders.map((o) => (
                <div key={o.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <div className="font-medium">
                      <span className="font-mono-tabular">{o.orderNumber}</span> · {o.tableLabel}
                    </div>
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                      {o.source} · {o.items.length} items · {o.guestName}
                    </div>
                  </div>
                  <StatusLabel tone={o.status === 'READY' || o.status === 'SERVED' ? 'success' : 'warning'}>
                    {o.status}
                  </StatusLabel>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Verified Payment Summary</h2>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span className="text-[#635D56] dark:text-[#A8A096]">Cash Collected</span>
              <span className="font-mono-tabular font-semibold">{formatInr(data.paymentSummary.cash)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span className="text-[#635D56] dark:text-[#A8A096]">Merchant UPI</span>
              <span className="font-mono-tabular font-semibold">{formatInr(data.paymentSummary.upi)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span className="text-[#635D56] dark:text-[#A8A096]">Card Settlements</span>
              <span className="font-mono-tabular font-semibold">{formatInr(data.paymentSummary.card)}</span>
            </div>
            <div className="flex justify-between pt-1 font-semibold">
              <span>Total Verified</span>
              <span className="font-mono-tabular">{formatInr(data.metrics.totalCollectedInr)}</span>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-2">
            <h3 className="text-xs font-semibold text-[#635D56] dark:text-[#A8A096]">Recent Workspace Activity</h3>
            {data.recentActivity.slice(0, 4).map((a) => (
              <div key={a.id} className="text-xs flex justify-between gap-2">
                <span className="truncate">{a.action}</span>
                <span className="font-mono-tabular text-[#635D56] dark:text-[#A8A096] shrink-0">
                  {a.createdAt.slice(11, 16)}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function MenuManagementView() {
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', hindiName: '', displayOrder: 0 });
  const [itemModal, setItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemForm, setItemForm] = useState({
    categoryId: '',
    name: '',
    hindiName: '',
    description: '',
    priceInr: '250.00',
    isVeg: true,
    spiceLevel: SpiceLevel.MEDIUM,
    isBestseller: false,
    isAvailable: true,
    outOfStock: false,
    imageDataUrl: '',
    variantsText: '',
    addonsText: '',
  });

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest<{ categories: MenuCategory[]; items: MenuItem[] }>('/tenant/menu');
      setCategories(res.categories);
      setItems(res.items);
      if (!itemForm.categoryId && res.categories[0]) {
        setItemForm((f) => ({ ...f, categoryId: res.categories[0].id }));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load menu');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openNewItem() {
    setEditingItem(null);
    setItemForm({
      categoryId: categories[0]?.id || '',
      name: '',
      hindiName: '',
      description: '',
      priceInr: '250.00',
      isVeg: true,
      spiceLevel: SpiceLevel.MEDIUM,
      isBestseller: false,
      isAvailable: true,
      outOfStock: false,
      imageDataUrl: '',
      variantsText: '',
      addonsText: '',
    });
    setItemModal(true);
  }

  function openEditItem(item: MenuItem) {
    setEditingItem(item);
    setItemForm({
      categoryId: item.categoryId,
      name: item.name,
      hindiName: item.hindiName,
      description: item.description,
      priceInr: item.priceInr,
      isVeg: item.isVeg,
      spiceLevel: item.spiceLevel,
      isBestseller: item.isBestseller,
      isAvailable: item.isAvailable,
      outOfStock: item.outOfStock,
      imageDataUrl: item.imageDataUrl,
      variantsText: item.variants.map((v) => `${v.name}:${v.priceDeltaInr}`).join(', '),
      addonsText: item.addons.map((a) => `${a.name}:${a.priceInr}`).join(', '),
    });
    setItemModal(true);
  }

  function parsePairs(text: string, isVariant: boolean) {
    return text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part, idx) => {
        const [name, price] = part.split(':').map((x) => x.trim());
        return isVariant
          ? { id: `v-${idx}-${Date.now()}`, name: name || 'Regular', priceDeltaInr: price || '0.00' }
          : { id: `a-${idx}-${Date.now()}`, name: name || 'Extra', priceInr: price || '30.00' };
      });
  }

  async function saveCategory(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/tenant/categories', { method: 'POST', body: catForm });
    setCatForm({ name: '', hindiName: '', displayOrder: categories.length + 1 });
    setCatModal(false);
    load();
  }

  async function saveItem(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      categoryId: itemForm.categoryId,
      name: itemForm.name,
      hindiName: itemForm.hindiName,
      description: itemForm.description,
      imageDataUrl: itemForm.imageDataUrl,
      priceInr: itemForm.priceInr,
      isVeg: itemForm.isVeg,
      spiceLevel: itemForm.spiceLevel,
      isBestseller: itemForm.isBestseller,
      isAvailable: itemForm.isAvailable,
      outOfStock: itemForm.outOfStock,
      displayOrder: items.length + 1,
      variants: parsePairs(itemForm.variantsText, true),
      addons: parsePairs(itemForm.addonsText, false),
    };
    if (editingItem) {
      await apiRequest(`/tenant/menu-items/${editingItem.id}`, { method: 'PATCH', body });
    } else {
      await apiRequest('/tenant/menu-items', { method: 'POST', body });
    }
    setItemModal(false);
    load();
  }

  if (loading) return <TableSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Menu & Categories</h1>
          <p className="text-xs text-[#635D56] dark:text-[#A8A096]">
            Manage bilingual dishes, variants, add-ons, spice levels, and live stock availability.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setCatModal(true)}>
            <Plus className="w-4 h-4" />
            Add Category
          </Button>
          <Button size="sm" onClick={openNewItem} disabled={categories.length === 0}>
            <Plus className="w-4 h-4" />
            Add Dish
          </Button>
        </div>
      </div>

      {err && <AlertBanner tone="error" message={err} />}

      {categories.length === 0 ? (
        <EmptyState
          title="No menu categories yet"
          description="Create your first category such as Starters, Curries, or Beverages before adding dishes."
          action={<Button onClick={() => setCatModal(true)}>Create First Category</Button>}
        />
      ) : (
        <div className="space-y-6">
          {categories.map((cat) => {
            const catItems = items.filter((i) => i.categoryId === cat.id);
            return (
              <Panel key={cat.id} className="p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-3">
                  <div>
                    <h2 className="text-base font-semibold">
                      {cat.name} {cat.hindiName ? `· ${cat.hindiName}` : ''}
                    </h2>
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{catItems.length} dishes</div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await apiRequest(`/tenant/categories/${cat.id}`, { method: 'DELETE' });
                      load();
                    }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>

                {catItems.length === 0 ? (
                  <p className="text-sm text-[#635D56] dark:text-[#A8A096]">No dishes in this category.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                        <tr>
                          <th className="py-2 pr-4">Dish</th>
                          <th className="py-2 pr-4">Diet & Spice</th>
                          <th className="py-2 pr-4 text-right">Price</th>
                          <th className="py-2 pr-4">Stock</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                        {catItems.map((item) => (
                          <tr key={item.id}>
                            <td className="py-3 pr-4">
                              <div className="font-medium">
                                {item.name} {item.hindiName ? `(${item.hindiName})` : ''}
                              </div>
                              <div className="text-xs text-[#635D56] dark:text-[#A8A096] truncate max-w-md">
                                {item.description}
                              </div>
                            </td>
                            <td className="py-3 pr-4 text-xs">
                              <span className={item.isVeg ? 'text-[#15803D] dark:text-[#22C55E]' : 'text-[#B91C1C] dark:text-[#EF4444]'}>
                                {item.isVeg ? 'Veg' : 'Non-Veg'}
                              </span>{' '}
                              · {item.spiceLevel}
                              {item.isBestseller ? ' · Bestseller' : ''}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono-tabular font-medium">
                              {formatInr(item.priceInr)}
                            </td>
                            <td className="py-3 pr-4">
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/tenant/menu-items/${item.id}`, {
                                    method: 'PATCH',
                                    body: { outOfStock: !item.outOfStock },
                                  });
                                  load();
                                }}
                                className="text-xs underline"
                              >
                                {item.outOfStock ? (
                                  <StatusLabel tone="danger">Out of Stock</StatusLabel>
                                ) : (
                                  <StatusLabel tone="success">In Stock</StatusLabel>
                                )}
                              </button>
                            </td>
                            <td className="py-3 text-right space-x-2">
                              <Button size="sm" variant="ghost" onClick={() => openEditItem(item)}>
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={async () => {
                                  await apiRequest(`/tenant/menu-items/${item.id}`, { method: 'DELETE' });
                                  load();
                                }}
                              >
                                Delete
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}

      <Modal open={catModal} title="Add Menu Category" onClose={() => setCatModal(false)}>
        <form onSubmit={saveCategory} className="space-y-4">
          <Input label="Category Name (English)" required value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
          <Input label="Hindi Name (Optional)" value={catForm.hindiName} onChange={(e) => setCatForm({ ...catForm, hindiName: e.target.value })} />
          <Input label="Display Order" type="number" value={catForm.displayOrder} onChange={(e) => setCatForm({ ...catForm, displayOrder: Number(e.target.value) })} />
          <Button type="submit" className="w-full">Save Category</Button>
        </form>
      </Modal>

      <Modal open={itemModal} title={editingItem ? 'Edit Menu Dish' : 'Add Menu Dish'} onClose={() => setItemModal(false)} maxWidth="max-w-xl">
        <form onSubmit={saveItem} className="space-y-4">
          <Select label="Category" value={itemForm.categoryId} onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Dish Name (English)" required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} />
            <Input label="Hindi Name (Optional)" value={itemForm.hindiName} onChange={(e) => setItemForm({ ...itemForm, hindiName: e.target.value })} />
          </div>
          <Input label="Description" value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Input label="Base Price (INR)" required value={itemForm.priceInr} onChange={(e) => setItemForm({ ...itemForm, priceInr: e.target.value })} />
            <Select label="Spice Level" value={itemForm.spiceLevel} onChange={(e) => setItemForm({ ...itemForm, spiceLevel: e.target.value as SpiceLevel })}>
              <option value={SpiceLevel.MILD}>Mild</option>
              <option value={SpiceLevel.MEDIUM}>Medium</option>
              <option value={SpiceLevel.HOT}>Hot</option>
              <option value={SpiceLevel.EXTRA_HOT}>Extra Hot</option>
            </Select>
            <Select label="Diet" value={itemForm.isVeg ? 'veg' : 'nonveg'} onChange={(e) => setItemForm({ ...itemForm, isVeg: e.target.value === 'veg' })}>
              <option value="veg">Veg</option>
              <option value="nonveg">Non-Veg</option>
            </Select>
          </div>
          <Input
            label="Variants (comma-separated Name:DeltaINR, e.g. Half:0, Full:180)"
            value={itemForm.variantsText}
            onChange={(e) => setItemForm({ ...itemForm, variantsText: e.target.value })}
          />
          <Input
            label="Add-ons (comma-separated Name:PriceINR, e.g. Extra Cheese:50)"
            value={itemForm.addonsText}
            onChange={(e) => setItemForm({ ...itemForm, addonsText: e.target.value })}
          />
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={itemForm.isBestseller} onChange={(e) => setItemForm({ ...itemForm, isBestseller: e.target.checked })} />
              Bestseller
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={itemForm.isAvailable} onChange={(e) => setItemForm({ ...itemForm, isAvailable: e.target.checked })} />
              Visible on Menu
            </label>
          </div>
          <Button type="submit" className="w-full">{editingItem ? 'Update Dish' : 'Create Dish'}</Button>
        </form>
      </Modal>
    </div>
  );
}

export function TablesAndQrView() {
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);
  const [tables, setTables] = useState<
    {
      id: string;
      tableNumber: string;
      name: string;
      capacity: number;
      areaName: string;
      activeToken: string | null;
      qrPath: string | null;
      qrPngDataUrl: string | null;
    }[]
  >([]);
  const [err, setErr] = useState<string | null>(null);
  const [areaName, setAreaName] = useState('');
  const [tableModal, setTableModal] = useState(false);
  const [tableForm, setTableForm] = useState({ diningAreaId: '', tableNumber: '', name: '', capacity: 4 });

  async function load() {
    setErr(null);
    try {
      const res = await apiRequest<{ diningAreas: typeof areas; tables: typeof tables }>('/tenant/tables');
      setAreas(res.diningAreas);
      setTables(res.tables);
      if (!tableForm.diningAreaId && res.diningAreas[0]) {
        setTableForm((f) => ({ ...f, diningAreaId: res.diningAreas[0].id }));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load tables');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function addArea(e: React.FormEvent) {
    e.preventDefault();
    if (!areaName.trim()) return;
    await apiRequest('/tenant/dining-areas', { method: 'POST', body: { name: areaName } });
    setAreaName('');
    load();
  }

  async function addTable(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/tenant/tables', { method: 'POST', body: tableForm });
      setTableModal(false);
      setTableForm({ diningAreaId: areas[0]?.id || '', tableNumber: '', name: '', capacity: 4 });
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to create table');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Dining Areas, Tables & QR Codes</h1>
          <p className="text-xs text-[#635D56] dark:text-[#A8A096]">
            Opaque cryptographic tokens keep customer QR links tamper-proof and instantly revocable.
          </p>
        </div>
        <Button size="sm" onClick={() => setTableModal(true)} disabled={areas.length === 0}>
          <Plus className="w-4 h-4" />
          Add Table
        </Button>
      </div>

      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

      <Panel className="p-4 flex flex-wrap items-end gap-3">
        <form onSubmit={addArea} className="flex flex-wrap items-end gap-3 flex-1">
          <div className="w-64">
            <Input label="New Dining Area" placeholder="e.g. Rooftop Deck" value={areaName} onChange={(e) => setAreaName(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary">Add Area</Button>
        </form>
        <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
          Areas: {areas.map((a) => a.name).join(' · ') || 'None yet'}
        </div>
      </Panel>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {tables.map((t) => (
          <Panel key={t.id} className="p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono-tabular text-sm font-bold">{t.tableNumber}</div>
                <div className="text-base font-semibold">{t.name}</div>
                <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                  {t.areaName} · {t.capacity} seats
                </div>
              </div>
              <StatusLabel tone={t.activeToken ? 'success' : 'danger'}>
                {t.activeToken ? 'QR Active' : 'QR Revoked'}
              </StatusLabel>
            </div>

            {t.qrPngDataUrl ? (
              <div className="flex flex-col items-center p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#121110] border border-[#E5E0D8] dark:border-[#2E2A26]">
                <img src={t.qrPngDataUrl} alt={`QR for ${t.tableNumber}`} className="w-40 h-40 rounded" />
                <div className="mt-2 text-[11px] font-mono-tabular text-[#635D56] dark:text-[#A8A096] break-all text-center">
                  {t.qrPath}
                </div>
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-[#635D56] dark:text-[#A8A096] rounded-lg border border-dashed border-[#E5E0D8] dark:border-[#2E2A26]">
                QR revoked. Regenerate to issue a new table token.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
              {t.qrPath && (
                <Link href={t.qrPath}>
                  <Button size="sm" variant="secondary">
                    <ExternalLink className="w-3.5 h-3.5" />
                    Preview
                  </Button>
                </Link>
              )}
              {t.qrPngDataUrl && (
                <a href={t.qrPngDataUrl} download={`qr-${t.tableNumber}.png`}>
                  <Button size="sm" variant="secondary">
                    <Download className="w-3.5 h-3.5" />
                    PNG
                  </Button>
                </a>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => window.print()}
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await apiRequest(`/tenant/tables/${t.id}/regenerate-qr`, { method: 'POST' });
                  load();
                }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Rotate
              </Button>
              {t.activeToken && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await apiRequest(`/tenant/tables/${t.id}/revoke-qr`, { method: 'POST' });
                    load();
                  }}
                >
                  Revoke
                </Button>
              )}
            </div>
          </Panel>
        ))}
      </div>

      <Modal open={tableModal} title="Add Dining Table" onClose={() => setTableModal(false)}>
        <form onSubmit={addTable} className="space-y-4">
          <Select label="Dining Area" value={tableForm.diningAreaId} onChange={(e) => setTableForm({ ...tableForm, diningAreaId: e.target.value })}>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
          <Input label="Table Number" required placeholder="T-04" value={tableForm.tableNumber} onChange={(e) => setTableForm({ ...tableForm, tableNumber: e.target.value })} />
          <Input label="Table Name" required placeholder="Corner Booth" value={tableForm.name} onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })} />
          <Input label="Capacity (Seats)" type="number" min={1} max={30} value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: Number(e.target.value) })} />
          <Button type="submit" className="w-full">Create Table & Generate QR</Button>
        </form>
      </Modal>
    </div>
  );
}
