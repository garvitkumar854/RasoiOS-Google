import JSZip from 'jszip';
import {
  BackupJob,
  Bill,
  Branch,
  Customer,
  DiningArea,
  DiscountOffer,
  MenuCategory,
  MenuItem,
  Order,
  Payment,
  Restaurant,
  RestaurantSettings,
  RestaurantTable,
  TableQrToken,
} from '../../../packages/shared/src/types.js';
import { generateId, sha256Hex } from './crypto.js';
import type { BlobStore } from './persistence.js';
import { StoreState } from './store.js';

export const BACKUP_ARCHIVE_VERSION = '1.0.0';

export interface BackupManifest {
  version: string;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  createdAtUtc: string;
  excludedFields: string[];
  counts: Record<string, number>;
}

export interface RestorePreviewSummary {
  valid: boolean;
  version: string;
  restaurantId: string;
  restaurantName: string;
  createdAtUtc: string;
  counts: Record<string, number>;
  checksumVerified: boolean;
}

function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const esc = (val: string | number | boolean | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

/** Where a backup ZIP lives inside the blob store (Supabase Storage bucket / local folder). */
export function backupBlobKey(job: Pick<BackupJob, 'restaurantId' | 'id'>): string {
  return `${job.restaurantId}/${job.id}.zip`;
}

export async function buildTenantBackupArchive(
  state: StoreState,
  blobs: BlobStore,
  restaurantId: string,
  actorUserId: string,
  kind: 'MANUAL' | 'PRE_RESTORE_SNAPSHOT' = 'MANUAL'
): Promise<{ job: BackupJob; zipBase64: string }> {
  const restaurant = state.restaurants.find((r) => r.id === restaurantId);
  if (!restaurant) {
    throw new Error('Restaurant not found');
  }

  const settings = state.settings.find((s) => s.restaurantId === restaurantId) ?? null;
  const branches = state.branches.filter((b) => b.restaurantId === restaurantId);
  const memberships = state.memberships
    .filter((m) => m.restaurantId === restaurantId)
    .map((m) => {
      const user = state.users.find((u) => u.id === m.userId);
      return {
        membershipId: m.id,
        userId: m.userId,
        role: m.role,
        isActive: m.isActive,
        name: user?.name ?? 'Staff Member',
        email: user?.normalizedEmail ?? '',
        mobile: user?.mobile ?? '',
      };
    });

  const categories = state.categories.filter((c) => c.restaurantId === restaurantId);
  const menuItems = state.menuItems.filter((m) => m.restaurantId === restaurantId);
  const diningAreas = state.diningAreas.filter((d) => d.restaurantId === restaurantId);
  const tables = state.tables.filter((t) => t.restaurantId === restaurantId);
  const qrTokens = state.qrTokens.filter((q) => q.restaurantId === restaurantId);
  const customers = state.customers.filter((c) => c.restaurantId === restaurantId);
  const offers = state.offers.filter((o) => o.restaurantId === restaurantId);
  const orders = state.orders.filter((o) => o.restaurantId === restaurantId);
  const bills = state.bills.filter((b) => b.restaurantId === restaurantId);
  const payments = state.payments.filter((p) => p.restaurantId === restaurantId);

  const createdAtUtc = new Date().toISOString();

  const manifest: BackupManifest = {
    version: BACKUP_ARCHIVE_VERSION,
    restaurantId: restaurant.id,
    restaurantSlug: restaurant.slug,
    restaurantName: restaurant.name,
    createdAtUtc,
    excludedFields: ['passwordHash', 'verificationToken', 'resetToken', 'sessions'],
    counts: {
      branches: branches.length,
      staffMemberships: memberships.length,
      categories: categories.length,
      menuItems: menuItems.length,
      diningAreas: diningAreas.length,
      tables: tables.length,
      qrTokens: qrTokens.length,
      customers: customers.length,
      offers: offers.length,
      orders: orders.length,
      bills: bills.length,
      payments: payments.length,
    },
  };

  const files: Record<string, string> = {
    'manifest.json': JSON.stringify(manifest, null, 2),
    'data/restaurant.json': JSON.stringify(restaurant, null, 2),
    'data/settings.json': JSON.stringify(settings, null, 2),
    'data/branches.json': JSON.stringify(branches, null, 2),
    'data/staff_memberships.json': JSON.stringify(memberships, null, 2),
    'data/categories.json': JSON.stringify(categories, null, 2),
    'data/menu_items.json': JSON.stringify(menuItems, null, 2),
    'data/dining_areas.json': JSON.stringify(diningAreas, null, 2),
    'data/tables.json': JSON.stringify(tables, null, 2),
    'data/qr_tokens.json': JSON.stringify(qrTokens, null, 2),
    'data/customers.json': JSON.stringify(customers, null, 2),
    'data/offers.json': JSON.stringify(offers, null, 2),
    'data/orders.json': JSON.stringify(orders, null, 2),
    'data/bills.json': JSON.stringify(bills, null, 2),
    'data/payments.json': JSON.stringify(payments, null, 2),
    'media/manifest.json': JSON.stringify(
      {
        logoDataUrlPresent: Boolean(restaurant.logoDataUrl),
        upiQrDataUrlPresent: Boolean(settings?.upiQrDataUrl),
        menuItemsWithImages: menuItems.filter((i) => Boolean(i.imageDataUrl)).length,
      },
      null,
      2
    ),
    'csv/menu_items.csv': toCsv(
      ['ID', 'Name', 'HindiName', 'PriceINR', 'Veg', 'SpiceLevel', 'Available', 'OutOfStock'],
      menuItems.map((i) => [i.id, i.name, i.hindiName, i.priceInr, i.isVeg, i.spiceLevel, i.isAvailable, i.outOfStock])
    ),
    'csv/orders.csv': toCsv(
      ['OrderNumber', 'Table', 'Source', 'Status', 'GuestName', 'CreatedAt'],
      orders.map((o) => [o.orderNumber, o.tableLabel, o.source, o.status, o.guestName, o.createdAt])
    ),
    'csv/bills.csv': toCsv(
      ['BillNumber', 'SubtotalINR', 'DiscountINR', 'CGST', 'SGST', 'ServiceCharge', 'TotalPayableINR', 'PaymentStatus', 'CreatedAt'],
      bills.map((b) => [b.billNumber, b.subtotalInr, b.discountInr, b.cgstInr, b.sgstInr, b.serviceChargeInr, b.totalPayableInr, b.paymentStatus, b.createdAt])
    ),
    'csv/payments.csv': toCsv(
      ['PaymentID', 'BillID', 'Method', 'AmountINR', 'ReferenceID', 'Status', 'CreatedAt'],
      payments.map((p) => [p.id, p.billId, p.method, p.amountInr, p.referenceId, p.status, p.createdAt])
    ),
  };

  const checksumMap: Record<string, string> = {};
  const zip = new JSZip();
  for (const [filePath, content] of Object.entries(files)) {
    checksumMap[filePath] = sha256Hex(content);
    zip.file(filePath, content);
  }
  const checksumText = JSON.stringify(checksumMap, null, 2);
  zip.file('checksums.sha256', checksumText);

  const zipBase64 = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
  const archiveChecksum = sha256Hex(zipBase64);
  const totalRecords = Object.values(manifest.counts).reduce((acc, n) => acc + n, 0);

  const job: BackupJob = {
    id: generateId(),
    restaurantId,
    version: BACKUP_ARCHIVE_VERSION,
    checksum: archiveChecksum,
    recordCount: totalRecords,
    kind,
    createdByUserId: actorUserId,
    createdAt: createdAtUtc,
  };

  // Upload first: if storage fails we must not record a backup that has no file.
  await blobs.put(backupBlobKey(job), Buffer.from(zipBase64, 'base64'));
  state.backupJobs.unshift(job);
  return { job, zipBase64 };
}

export async function parseAndVerifyBackupArchive(
  zipBase64: string,
  expectedRestaurantId: string
): Promise<{
  preview: RestorePreviewSummary;
  payload: {
    restaurant: Restaurant;
    settings: RestaurantSettings | null;
    branches: Branch[];
    categories: MenuCategory[];
    menuItems: MenuItem[];
    diningAreas: DiningArea[];
    tables: RestaurantTable[];
    qrTokens: TableQrToken[];
    customers: Customer[];
    offers: DiscountOffer[];
    orders: Order[];
    bills: Bill[];
    payments: Payment[];
  };
}> {
  const zip = await JSZip.loadAsync(Buffer.from(zipBase64, 'base64'));
  const manifestFile = zip.file('manifest.json');
  const checksumFile = zip.file('checksums.sha256');
  if (!manifestFile || !checksumFile) {
    throw new Error('Invalid backup archive: missing manifest.json or checksums.sha256');
  }

  const manifestRaw = await manifestFile.async('string');
  const checksumRaw = await checksumFile.async('string');
  const manifest = JSON.parse(manifestRaw) as BackupManifest;
  const checksums = JSON.parse(checksumRaw) as Record<string, string>;

  if (manifest.version !== BACKUP_ARCHIVE_VERSION) {
    throw new Error(`Unsupported backup archive version: ${manifest.version}`);
  }

  if (manifest.restaurantId !== expectedRestaurantId) {
    const err = new Error('Cross-tenant backup restore rejected: archive belongs to another restaurant');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  for (const [filePath, expectedHash] of Object.entries(checksums)) {
    const entry = zip.file(filePath);
    if (!entry) {
      throw new Error(`Backup integrity check failed: missing ${filePath}`);
    }
    const content = await entry.async('string');
    if (sha256Hex(content) !== expectedHash) {
      throw new Error(`Backup integrity check failed: checksum mismatch on ${filePath}`);
    }
  }

  const readJson = async <T>(filePath: string): Promise<T> => {
    const f = zip.file(filePath);
    if (!f) throw new Error(`Missing ${filePath} in archive`);
    return JSON.parse(await f.async('string')) as T;
  };

  const payload = {
    restaurant: await readJson<Restaurant>('data/restaurant.json'),
    settings: await readJson<RestaurantSettings | null>('data/settings.json'),
    branches: await readJson<Branch[]>('data/branches.json'),
    categories: await readJson<MenuCategory[]>('data/categories.json'),
    menuItems: await readJson<MenuItem[]>('data/menu_items.json'),
    diningAreas: await readJson<DiningArea[]>('data/dining_areas.json'),
    tables: await readJson<RestaurantTable[]>('data/tables.json'),
    qrTokens: await readJson<TableQrToken[]>('data/qr_tokens.json'),
    customers: await readJson<Customer[]>('data/customers.json'),
    offers: await readJson<DiscountOffer[]>('data/offers.json'),
    orders: await readJson<Order[]>('data/orders.json'),
    bills: await readJson<Bill[]>('data/bills.json'),
    payments: await readJson<Payment[]>('data/payments.json'),
  };

  if (payload.restaurant.id !== expectedRestaurantId) {
    const err = new Error('Cross-tenant payload mismatch rejected');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  return {
    preview: {
      valid: true,
      version: manifest.version,
      restaurantId: manifest.restaurantId,
      restaurantName: manifest.restaurantName,
      createdAtUtc: manifest.createdAtUtc,
      counts: manifest.counts,
      checksumVerified: true,
    },
    payload,
  };
}

export async function executeSafeTenantRestore(
  state: StoreState,
  blobs: BlobStore,
  expectedRestaurantId: string,
  actorUserId: string,
  zipBase64: string
): Promise<{ preRestoreBackupId: string; restoredCounts: Record<string, number> }> {
  const { preview, payload } = await parseAndVerifyBackupArchive(zipBase64, expectedRestaurantId);

  // Automatic pre-restore snapshot of current state
  const snapshot = await buildTenantBackupArchive(state, blobs, expectedRestaurantId, actorUserId, 'PRE_RESTORE_SNAPSHOT');

  // Force all restored records to belong strictly to expectedRestaurantId (defense in depth)
  const rid = expectedRestaurantId;
  const rIdx = state.restaurants.findIndex((r) => r.id === rid);
  if (rIdx >= 0) {
    state.restaurants[rIdx] = { ...payload.restaurant, id: rid };
  }

  state.settings = state.settings.filter((s) => s.restaurantId !== rid);
  if (payload.settings) {
    state.settings.push({ ...payload.settings, restaurantId: rid });
  }

  state.branches = state.branches.filter((x) => x.restaurantId !== rid).concat(payload.branches.map((x) => ({ ...x, restaurantId: rid })));
  state.categories = state.categories.filter((x) => x.restaurantId !== rid).concat(payload.categories.map((x) => ({ ...x, restaurantId: rid })));
  state.menuItems = state.menuItems.filter((x) => x.restaurantId !== rid).concat(payload.menuItems.map((x) => ({ ...x, restaurantId: rid })));
  state.diningAreas = state.diningAreas.filter((x) => x.restaurantId !== rid).concat(payload.diningAreas.map((x) => ({ ...x, restaurantId: rid })));
  state.tables = state.tables.filter((x) => x.restaurantId !== rid).concat(payload.tables.map((x) => ({ ...x, restaurantId: rid })));
  state.qrTokens = state.qrTokens.filter((x) => x.restaurantId !== rid).concat(payload.qrTokens.map((x) => ({ ...x, restaurantId: rid })));
  state.customers = state.customers.filter((x) => x.restaurantId !== rid).concat(payload.customers.map((x) => ({ ...x, restaurantId: rid })));
  state.offers = state.offers.filter((x) => x.restaurantId !== rid).concat(payload.offers.map((x) => ({ ...x, restaurantId: rid })));
  state.orders = state.orders.filter((x) => x.restaurantId !== rid).concat(payload.orders.map((x) => ({ ...x, restaurantId: rid })));
  state.bills = state.bills.filter((x) => x.restaurantId !== rid).concat(payload.bills.map((x) => ({ ...x, restaurantId: rid })));
  state.payments = state.payments.filter((x) => x.restaurantId !== rid).concat(payload.payments.map((x) => ({ ...x, restaurantId: rid })));

  state.auditLogs.unshift({
    id: generateId(),
    restaurantId: rid,
    actorUserId,
    actorScope: 'TENANT',
    action: 'BACKUP_RESTORED',
    targetType: 'BACKUP',
    targetId: snapshot.job.id,
    metadata: {
      preRestoreBackupId: snapshot.job.id,
      restoredCounts: preview.counts,
      backupCreatedAtUtc: preview.createdAtUtc,
    },
    createdAt: new Date().toISOString(),
  });

  return {
    preRestoreBackupId: snapshot.job.id,
    restoredCounts: preview.counts,
  };
}
