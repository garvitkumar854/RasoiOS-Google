import crypto from 'node:crypto';

/**
 * Turns the version 1 JSON document into version 2 rows. No network or database access,
 * so tests/migration.test.ts can check it fully. Delete with migrate-v1.ts once you are live.
 */

type V1 = Record<string, any>;
type Row = Record<string, any>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keeps real ids. Old demo ids like "rest-spice-courtyard" always map to the same new id, so re-running is safe. */
export function toId(id: string): string {
  if (UUID.test(id)) return id.toLowerCase();
  const h = crypto.createHash('sha256').update(`rasoios:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const DAY = 86_400_000;
const num = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;
const cut = (v: unknown, n: number) => String(v ?? '').slice(0, n);

export interface Migration {
  users: { id: string; email: string; password_hash: string; full_name: string; phone: string; created_at: string }[];
  plans: Row[];
  restaurants: Row[];
  settings: Row[];
  memberships: Row[];
  subscriptions: (Row & { plan_code: string; requested_plan_code: string | null })[];
  events: Row[];
  saasPayments: Row[];
  trialClaims: Row[];
  support: Row[];
  platform: Row;
  /** One document per restaurant for the import_restaurant function. */
  data: Record<string, Record<string, Row[]>>;
  images: { path: string; mime: string; base64: string }[];
  notes: string[];
}

export function transformV1(v1: V1, now = Date.now()): Migration {
  const notes: string[] = [];
  const images: Migration['images'] = [];
  const live = v1.restaurants.filter((r: V1) => r.status !== 'DELETED');
  const liveIds = new Set<string>(live.map((r: V1) => r.id));
  if (live.length < v1.restaurants.length) notes.push(`${v1.restaurants.length - live.length} deleted restaurant(s) skipped.`);

  /** Moves an embedded image to a file. Web addresses are kept as they are. */
  const image = (dataUrl: string, folder: string, name: string): string | null => {
    if (!dataUrl) return null;
    if (/^https?:\/\//.test(dataUrl)) return dataUrl;
    const m = dataUrl.match(/^data:(image\/(webp|jpeg|png));base64,(.+)$/s);
    if (!m) {
      notes.push(`Image for ${folder}/${name} is in an unsupported format. Upload it again in the app.`);
      return null;
    }
    const path = `${folder}/${name}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`;
    images.push({ path, mime: m[1], base64: m[3] });
    return path;
  };

  const users = v1.users
    .filter((u: V1) => {
      const works = v1.memberships.some((m: V1) => m.userId === u.id && liveIds.has(m.restaurantId));
      if (u.isPlatformAdmin && !works) notes.push('The old Super Admin login is not copied. Create yours with "npm run admin:create".');
      return works || !u.isPlatformAdmin;
    })
    .map((u: V1) => ({
      id: toId(u.id),
      email: u.normalizedEmail,
      password_hash: u.passwordHash,
      full_name: cut(u.name, 100).padEnd(2, '.'),
      phone: cut(u.mobile, 20),
      created_at: u.createdAt,
    }));
  const userIds = new Set(users.map((u: Row) => u.id));
  const by = (id: string | null) => (id && userIds.has(toId(id)) ? toId(id) : null);

  const limitOf = (p: V1, key: string) => p.entitlements.find((e: V1) => e.featureKey === key);
  const plans = v1.plans.map((p: V1, i: number) => ({
    code: p.code,
    name: p.name,
    tagline: p.tagline,
    monthly_price: num(p.monthlyInr),
    yearly_price: num(p.yearlyInr),
    trial_days: Math.min(90, p.trialDays),
    max_tables: limitOf(p, 'max_tables')?.limitValue ?? null,
    max_staff: limitOf(p, 'max_staff')?.limitValue ?? null,
    // Same rule as supabase/migrations/0005_features_calls.sql uses for existing plans.
    features: [
      'qr_ordering', 'offers', 'customers', 'reports',
      ...((limitOf(p, 'kds_realtime')?.isEnabled ?? true) ? ['kitchen'] : []),
      ...((limitOf(p, 'self_backups')?.isEnabled ?? true) ? ['backups'] : []),
      ...(p.isFree ? [] : ['waiter_call', 'branding']),
    ],
    is_free: p.isFree,
    is_active: p.isActive,
    sort_order: i,
  }));

  const subscriptions = live.map((r: V1) => {
    const s = v1.subscriptions.find((x: V1) => x.restaurantId === r.id);
    const plan = v1.plans.find((p: V1) => p.id === s?.planId) ?? v1.plans.find((p: V1) => p.isFree);
    const row = {
      restaurant_id: toId(r.id),
      plan_code: plan.code as string,
      requested_plan_code: null as string | null,
      requested_cycle: null as string | null,
      requested_at: null as string | null,
      status: 'ACTIVE',
      billing_cycle: s?.billingCycle ?? 'MONTHLY',
      ends_at: null as string | null,
    };
    if (plan.isFree) return row;
    if (['EXPIRED', 'CANCELLED'].includes(s.status)) return { ...row, status: s.status, ends_at: s.renewsAt };
    row.status = s.status === 'TRIALING' ? 'TRIALING' : 'ACTIVE';
    row.ends_at = (row.status === 'TRIALING' ? s.trialEndsAt : s.renewsAt) ?? null;
    // Version 1 never checked end dates. Nobody should be locked out on moving day, so overdue ones get a week.
    if (s.status === 'PAST_DUE' || !row.ends_at || new Date(row.ends_at).getTime() < now) {
      row.ends_at = new Date(now + 7 * DAY).toISOString();
      Object.assign(row, { requested_plan_code: plan.code, requested_cycle: row.billing_cycle, requested_at: new Date(now).toISOString() });
      notes.push(`${r.name}: ${s.status} and unpaid or overdue. Kept open for 7 days; record the payment in /admin.`);
    }
    return row;
  });

  const data: Migration['data'] = {};
  for (const r of live) {
    const rid = toId(r.id);
    const mine = (key: string): V1[] => v1[key].filter((x: V1) => x.restaurantId === r.id);

    const categories = mine('categories').map((c) => ({ id: toId(c.id), name: cut(c.name, 80), name_hi: cut(c.hindiName, 80), sort_order: c.displayOrder, is_active: c.isActive }));
    const categoryIds = new Set(categories.map((c) => c.id));
    const fallback = (list: { id: string }[], ids: Set<string>, id: string, make: () => Row): string => {
      if (ids.has(toId(id))) return toId(id);
      const row = make();
      if (!ids.has(row.id)) {
        ids.add(row.id);
        list.push(row as { id: string });
      }
      return row.id;
    };

    const menu = mine('menuItems').map((m) => ({
      id: toId(m.id),
      category_id: fallback(categories, categoryIds, m.categoryId, () => ({ id: toId(`${r.id}:other`), name: 'Other', name_hi: '', sort_order: 999, is_active: true })),
      name: cut(m.name, 120),
      name_hi: cut(m.hindiName, 120),
      description: cut(m.description, 400),
      image_path: image(m.imageDataUrl, `${rid}/menu`, toId(m.id)),
      price: num(m.priceInr),
      food_type: m.isVeg ? 'VEG' : 'NON_VEG',
      spice_level: m.spiceLevel,
      tags: [],
      is_bestseller: m.isBestseller,
      is_available: m.isAvailable,
      in_stock: !m.outOfStock,
      sort_order: m.displayOrder,
      variants: m.variants.map((v: V1) => ({ id: v.id, name: v.name, price_delta: num(v.priceDeltaInr) })),
      addons: m.addons.map((a: V1) => ({ id: a.id, name: a.name, price: num(a.priceInr) })),
    }));
    const veg = new Map(menu.map((m) => [m.id, m.food_type]));

    const areas = mine('diningAreas').map((d, i) => ({ id: toId(d.id), name: cut(d.name, 80), sort_order: i }));
    const areaIds = new Set(areas.map((x) => x.id));
    const unique = (set: Set<string>, value: string) => {
      let v = value;
      for (let n = 2; set.has(v); n++) v = `${value}-${n}`;
      set.add(v);
      return v;
    };
    const tableNumbers = new Set<string>();
    const tables = mine('tables').map((t) => {
      const qr = mine('qrTokens').find((q) => q.tableId === t.id && q.isActive);
      return {
        id: toId(t.id),
        area_id: fallback(areas, areaIds, t.diningAreaId, () => ({ id: toId(`${r.id}:main`), name: 'Main dining', sort_order: 0 })),
        number: unique(tableNumbers, cut(t.tableNumber, 16)),
        name: cut(t.name, 60),
        capacity: Math.min(50, Math.max(1, t.capacity)),
        qr_token: qr?.token ?? crypto.randomUUID().replace(/-/g, ''), // keeps printed QR codes working
        qr_enabled: Boolean(qr),
      };
    });
    const tableIds = new Set(tables.map((t) => t.id));

    const codes = new Set<string>();
    const offers = mine('offers').map((o) => {
      const starts = new Date(o.startsAt);
      const ends = new Date(o.endsAt);
      const valid = ends > starts;
      return {
        id: toId(o.id),
        code: unique(codes, cut(o.code, 26).toUpperCase()),
        title: cut(o.title, 100),
        discount_type: o.discountType,
        discount_value: o.discountType === 'PERCENTAGE' ? Math.min(100, num(o.discountValue)) : num(o.discountValue),
        min_order: num(o.minOrderInr),
        category_id: o.applicableCategoryId && categoryIds.has(toId(o.applicableCategoryId)) ? toId(o.applicableCategoryId) : null,
        starts_at: starts.toISOString(),
        ends_at: (valid ? ends : new Date(starts.getTime() + DAY)).toISOString(),
        is_active: o.isActive && valid,
      };
    });

    const customers = new Map<string, Row>();
    for (const c of mine('customers')) {
      const phone = cut(c.phone, 20).trim();
      if (phone.length < 6) continue; // version 1 also saved a "customer" for every guest without a phone
      const seen = customers.get(phone);
      if (seen) seen.visit_count += c.visitCount;
      else customers.set(phone, { id: toId(c.id), phone, name: cut(c.name, 80) || 'Guest', visit_count: c.visitCount, last_visit_at: c.createdAt, created_at: c.createdAt });
    }

    const payments = mine('payments').filter((p) => p.status === 'PAID' && num(p.amountInr) > 0);
    const orderNumbers = new Set<string>();
    const v1Bills = mine('bills');
    const orders = mine('orders').map((o) => {
      const bill = v1Bills.find((b) => b.orderId === o.id);
      const done = o.status === 'CANCELLED' || (o.status === 'SERVED' && bill?.paymentStatus === 'PAID');
      const stale = new Date(o.updatedAt).getTime() < now - DAY;
      const items = o.items.map((i: V1) => ({
        menu_item_id: toId(i.menuItemId),
        category_id: toId(i.categoryId),
        name: i.itemName,
        food_type: veg.get(toId(i.menuItemId)) ?? 'VEG',
        quantity: i.quantity,
        unit_price: num(i.unitPriceInr),
        variant: i.variantName,
        addons: i.addons.map((a: V1) => ({ name: a.name, price: num(a.priceInr) })),
        total: num(i.lineTotalInr),
        notes: i.notes,
      }));
      return {
        id: toId(o.id),
        table_id: tableIds.has(toId(o.tableId)) ? toId(o.tableId) : null,
        table_label: o.tableLabel,
        order_number: unique(orderNumbers, o.orderNumber),
        idempotency_key: o.idempotencyKey,
        source: o.source,
        status: o.status,
        guest_name: o.guestName === 'Walk-in Guest' ? '' : o.guestName,
        guest_phone: o.guestPhone,
        notes: o.notes,
        items,
        subtotal: num(items.reduce((a: number, i: Row) => a + i.total, 0)),
        history: o.statusHistory.map((h: V1) => ({ status: h.status, at: h.changedAt, by: by(h.changedByUserId) })),
        cancel_reason: '',
        created_at: o.createdAt,
        updated_at: o.updatedAt,
        closed_at: done || stale ? o.updatedAt : null,
      };
    });
    const orderById = new Map(orders.map((o) => [o.id, o]));

    const billNumbers = new Set<string>();
    const bills = v1Bills.map((b) => {
      const order = orderById.get(toId(b.orderId));
      const paid = num(payments.filter((p) => p.billId === b.id).reduce((a, p) => a + num(p.amountInr), 0));
      const lastPaid = payments.filter((p) => p.billId === b.id).map((p) => p.createdAt).sort().at(-1);
      const status = order?.status === 'CANCELLED' && paid === 0 ? 'VOID' : b.paymentStatus === 'PAID' ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
      return {
        id: toId(b.id),
        order_id: order?.id ?? null,
        order_number: order?.order_number ?? '',
        table_label: order?.table_label ?? '',
        bill_number: unique(billNumbers, b.billNumber),
        offer_code: b.offerCode,
        subtotal: num(b.subtotalInr),
        discount: num(b.discountInr),
        taxable: num(b.taxableAmountInr),
        service_charge: num(b.serviceChargeInr),
        cgst_percent: num(b.cgstPercent),
        sgst_percent: num(b.sgstPercent),
        cgst: num(b.cgstInr),
        sgst: num(b.sgstInr),
        total: num(b.totalPayableInr),
        paid,
        status,
        upi_claimed_at: b.customerMarkedUpiPaidAt,
        created_at: b.createdAt,
        paid_at: status === 'PAID' ? (lastPaid ?? b.createdAt) : null,
      };
    });
    const billIds = new Set(bills.map((b) => b.id));

    data[rid] = {
      menu_categories: categories,
      menu_items: menu,
      dining_areas: areas,
      dining_tables: tables,
      offers,
      customers: [...customers.values()],
      orders,
      bills,
      payments: payments
        .filter((p) => billIds.has(toId(p.billId)))
        .map((p) => ({
          id: toId(p.id),
          bill_id: toId(p.billId),
          method: p.method === 'SPLIT' ? 'CASH' : p.method,
          amount: num(p.amountInr),
          reference: cut(p.referenceId, 100),
          note: cut(p.method === 'SPLIT' ? `Split payment. ${p.notes}` : p.notes, 200),
          verified_by: by(p.verifiedByUserId),
          created_at: p.createdAt,
        })),
    };
  }

  const ps = v1.platformSettings ?? {};
  return {
    users,
    plans,
    restaurants: live.map((r: V1) => ({
      id: toId(r.id),
      slug: r.slug,
      name: r.name,
      description: cut(r.description, 400),
      email: r.businessEmail,
      phone: r.contactNumber,
      address: r.address,
      city: r.city,
      state: r.state,
      postal_code: r.postalCode,
      country: r.country,
      gstin: cut(r.gstin, 20),
      logo_path: image(r.logoDataUrl, `${toId(r.id)}/brand`, 'logo-v1'),
      timezone: r.timezone || 'Asia/Kolkata',
      status: r.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED',
      last_active_at: r.lastActiveAt,
      created_at: r.createdAt,
    })),
    settings: v1.settings
      .filter((s: V1) => liveIds.has(s.restaurantId))
      .map((s: V1) => ({
        restaurant_id: toId(s.restaurantId),
        gst_enabled: s.gstEnabled,
        cgst_percent: num(s.cgstPercent),
        sgst_percent: num(s.sgstPercent),
        service_charge_percent: num(s.serviceChargePercent),
        upi_id: s.upiId,
        upi_qr_path: image(s.upiQrDataUrl, `${toId(s.restaurantId)}/brand`, 'upi-v1'),
        receipt_header: s.receiptHeader,
        receipt_footer: s.receiptFooter,
        brand_color: s.brandAccentHex,
        require_guest_phone: s.requireGuestPhone,
        menu_notice: s.customerMenuNotice,
      })),
    memberships: v1.memberships
      .filter((m: V1) => liveIds.has(m.restaurantId) && by(m.userId))
      .map((m: V1) => ({ id: toId(m.id), restaurant_id: toId(m.restaurantId), user_id: toId(m.userId), role: m.role, is_active: m.isActive, created_at: m.createdAt })),
    subscriptions,
    events: v1.subscriptionHistory
      .filter((h: V1) => liveIds.has(h.restaurantId))
      .map((h: V1) => ({ id: toId(h.id), restaurant_id: toId(h.restaurantId), event: h.event, plan_name: h.planName, amount: num(h.amountInr), note: h.notes, created_at: h.createdAt })),
    saasPayments: v1.saasPayments
      .filter((p: V1) => liveIds.has(p.restaurantId))
      .map((p: V1) => ({ id: toId(p.id), restaurant_id: toId(p.restaurantId), plan_name: p.planName, billing_cycle: p.billingCycle, amount: num(p.amountInr), reference: p.reference, created_at: p.createdAt })),
    trialClaims: v1.trialEligibility.map((t: V1) => ({ email_hash: t.normalizedEmailHash, restaurant_id: toId(t.firstRestaurantId), claimed_at: t.trialUsedAt })),
    support: v1.supportRequests.map((s: V1) => ({ id: toId(s.id), name: s.name, email: s.email, subject: s.subject, message: s.message, status: s.status, created_at: s.createdAt })),
    platform: { support_email: ps.supportEmail ?? '', inactivity_days: ps.inactivityReminderDays ?? 21 },
    data,
    images,
    notes: [...new Set(notes)],
  };
}

/** Count and money totals for one restaurant, used to compare before and after. */
export function totals(d: Record<string, Row[]>) {
  const sum = (rows: Row[], key: string) => num(rows.reduce((a, r) => a + Number(r[key]), 0));
  return {
    categories: d.menu_categories.length,
    menu_items: d.menu_items.length,
    tables: d.dining_tables.length,
    orders: d.orders.length,
    order_value: sum(d.orders, 'subtotal'),
    bills: d.bills.length,
    billed: sum(d.bills, 'total'),
    payments: d.payments.length,
    collected: sum(d.payments, 'amount'),
  };
}
