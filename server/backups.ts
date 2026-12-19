import crypto from 'node:crypto';
import { gzipSync } from 'node:zlib';
import JSZip from 'jszip';
import { adminClient, ApiError, ok } from './supabase.js';

const FORMAT = 2;
/** How many of each kind are kept. Archives hold old invoices' order lines, so they are never deleted. */
const KEEP: Record<string, number> = { AUTO: 3, MANUAL: 5, PRE_RESTORE: 2 };

type Row = Record<string, unknown>;
type Export = Record<string, Row[]> & { restaurant: any };
export type BackupKind = 'MANUAL' | 'AUTO' | 'PRE_RESTORE' | 'ARCHIVE';

const sha256 = (data: Buffer | string) => crypto.createHash('sha256').update(data).digest('hex');
const bucket = () => adminClient().storage.from('backups');

/** Quotes a CSV cell and defuses text that a spreadsheet would run as a formula. */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns: string[], rows: Row[]): string {
  return [columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n');
}

export async function buildBackup(data: Export): Promise<{ zip: Buffer; records: number }> {
  const json = JSON.stringify(data);
  const counts = Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ format: FORMAT, restaurant_id: data.restaurant.id, name: data.restaurant.name, created_at: new Date().toISOString(), counts, sha256: sha256(json) }, null, 2));
  zip.file('data.json', json);
  zip.file('menu.csv', toCsv(['name', 'name_hi', 'price', 'food_type', 'is_available', 'in_stock'], data.menu_items));
  zip.file('orders.csv', toCsv(['order_number', 'table_label', 'source', 'status', 'guest_name', 'subtotal', 'created_at'], data.orders));
  zip.file('bills.csv', toCsv(['bill_number', 'order_number', 'subtotal', 'discount', 'taxable', 'service_charge', 'cgst', 'sgst', 'total', 'paid', 'status', 'created_at'], data.bills));
  zip.file('payments.csv', toCsv(['bill_id', 'method', 'amount', 'reference', 'created_at'], data.payments));
  return {
    zip: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }),
    records: Object.values(counts).reduce((a, b) => a + b, 0),
  };
}

export async function readBackup(file: Buffer, restaurantId: string) {
  const zip = await JSZip.loadAsync(file).catch(() => {
    throw new ApiError('This is not a RasoiOS backup file.');
  });
  const manifestText = await zip.file('manifest.json')?.async('string');
  const json = await zip.file('data.json')?.async('string');
  if (!manifestText || !json) throw new ApiError('This file is not a version 2 backup. Version 1 backups cannot be restored here.');
  const manifest = JSON.parse(manifestText) as { format: number; restaurant_id: string; name: string; created_at: string; counts: Record<string, number>; sha256: string };
  if (manifest.format !== FORMAT) throw new ApiError('This backup was made by a different version of RasoiOS.');
  if (manifest.restaurant_id !== restaurantId) throw new ApiError('This backup belongs to another restaurant.', 403);
  if (manifest.sha256 !== sha256(json)) throw new ApiError('This backup file is damaged.');
  return { manifest, data: JSON.parse(json) as Export };
}

async function store(restaurantId: string, kind: BackupKind, ext: string, contentType: string, body: Buffer, records: number, userId: string | null) {
  const path = `${restaurantId}/${kind.toLowerCase()}/${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
  ok(await bucket().upload(path, body, { contentType }));
  const row = { restaurant_id: restaurantId, kind, path, size_bytes: body.length, checksum: sha256(body), record_count: records, created_by: userId };
  return ok(await adminClient().from('backups').insert(row).select().single());
}

export async function createBackup(restaurantId: string, kind: Exclude<BackupKind, 'ARCHIVE'>, userId: string | null) {
  const data = ok(await adminClient().rpc('export_restaurant', { p_rid: restaurantId })) as Export;
  const { zip, records } = await buildBackup(data);
  const row = await store(restaurantId, kind, 'zip', 'application/zip', zip, records, userId);
  const old = ok(await adminClient().from('backups').select('id, path').eq('restaurant_id', restaurantId).eq('kind', kind).order('created_at', { ascending: false }).range(KEEP[kind], 999));
  if (old.length) {
    ok(await bucket().remove(old.map((b) => b.path)));
    ok(await adminClient().from('backups').delete().in('id', old.map((b) => b.id)).select('id'));
  }
  return row;
}

/** Step 1 (confirm = false) only describes the file. Step 2 takes a safety copy, then replaces the data. */
export async function restoreBackup(restaurantId: string, path: string, confirm: boolean, userId: string) {
  if (!path.startsWith(`${restaurantId}/`) || path.includes('..')) throw new ApiError('Backup not found.', 404);
  const { data: blob } = await bucket().download(path);
  if (!blob) throw new ApiError('Backup not found.', 404);
  const { manifest, data } = await readBackup(Buffer.from(await blob.arrayBuffer()), restaurantId);
  if (!confirm) return { name: manifest.name, created_at: manifest.created_at, counts: manifest.counts };
  await createBackup(restaurantId, 'PRE_RESTORE', userId);
  const { error } = await adminClient().rpc('import_restaurant', { p_rid: restaurantId, p: data });
  if (error) {
    console.error('restore failed', error.code, error.message);
    throw new ApiError('The backup could not be restored. Nothing was changed.');
  }
  if (path.startsWith(`${restaurantId}/uploads/`)) await bucket().remove([path]);
  ok(await adminClient().from('audit_logs').insert({ restaurant_id: restaurantId, actor_id: userId, action: 'BACKUP_RESTORED', detail: { created_at: manifest.created_at } }).select('id'));
  return { restored: true };
}

/** Moves old closed orders out of the database. They are deleted only after the file is safely stored. */
async function archiveOrders(restaurantId: string): Promise<number> {
  const old = ok(await adminClient().rpc('export_old_orders', { p_rid: restaurantId })) as { count: number; ids: string[] };
  // Wait for a worthwhile batch, so there are a few files rather than one per day.
  if (old.count < 500) return 0;
  await store(restaurantId, 'ARCHIVE', 'json.gz', 'application/gzip', gzipSync(JSON.stringify(old), { level: 9 }), old.count, null);
  return ok(await adminClient().rpc('delete_archived_orders', { p_rid: restaurantId, p_ids: old.ids })) as number;
}

/** Runs once a day from Vercel Cron (vercel.json). Each part is safe to repeat the next day if it is cut short. */
export async function dailyJob() {
  const deadline = Date.now() + 45_000;
  const db = adminClient();
  const summary: Record<string, unknown> = ok(await db.rpc('run_daily_job')) as any;
  const errors: string[] = [];
  let backups = 0;
  let archived = 0;

  const restaurants = ok(await db.from('restaurants').select('id, subscriptions(plans!subscriptions_plan_id_fkey(features))').eq('status', 'ACTIVE')) as any[];
  const weekAgo = new Date(Date.now() - 6.5 * 86_400_000).toISOString();
  const recent = new Set(ok(await db.from('backups').select('restaurant_id').eq('kind', 'AUTO').gt('created_at', weekAgo).limit(1000)).map((b) => b.restaurant_id));
  // A few each day rather than all at once.
  const perDay = Math.max(3, Math.ceil(restaurants.length / 6));
  for (const r of restaurants) {
    if (Date.now() > deadline) break;
    try {
      archived += await archiveOrders(r.id);
      if (backups < perDay && !recent.has(r.id) && r.subscriptions?.plans?.features?.includes('backups')) {
        await createBackup(r.id, 'AUTO', null);
        backups++;
      }
    } catch (err) {
      errors.push(`${r.id}: ${err instanceof Error ? err.message : err}`);
    }
  }

  const unused = ok(await db.rpc('unused_media')) as string[];
  if (unused.length) ok(await db.storage.from('media').remove(unused));
  if (errors.length) console.error('daily job errors', errors);
  return { ...summary, backups, archived_orders: archived, images_removed: unused.length, errors: errors.length };
}
