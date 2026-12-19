import { useQuery } from '@tanstack/react-query';
import { DatabaseBackup, Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Backup } from '../../../shared/types';
import { Badge, Button, buttonClass, Card, Confirm, Empty, Loaded, Notice, PageHeader } from '../../components/ui';
import { downloadBlob } from '../../lib/csv';
import { queryClient, useAction } from '../../lib/data';
import { bytes, formatDateTime } from '../../lib/format';
import { useWorkspace } from '../../lib/session';
import { api, friendly, run, supabase } from '../../lib/supabase';

const KIND: Record<Backup['kind'], string> = { MANUAL: 'Made by you', AUTO: 'Weekly', PRE_RESTORE: 'Before a restore', ARCHIVE: 'Old orders' };
const COUNTS: Record<string, string> = { menu_items: 'menu items', dining_tables: 'tables', customers: 'customers', orders: 'orders', bills: 'bills' };

interface Preview {
  path: string;
  name: string;
  created_at: string;
  counts: Record<string, number>;
}

export default function Backups() {
  const { rid, slug, subscription, readOnly, can } = useWorkspace();
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const query = useQuery({ queryKey: ['backups', rid], queryFn: () => run<Backup[]>(supabase.from('backups').select('*').eq('restaurant_id', rid).order('created_at', { ascending: false })) });
  const create = useAction(() => api('/backups', { restaurant_id: rid }), { refresh: ['backups'], success: 'Backup made. Download a copy to keep it safe.' });
  const download = useAction(async (b: Backup) => {
    const { data, error } = await supabase.storage.from('backups').download(b.path);
    if (error) throw new Error('This file could not be downloaded. Please try again.');
    downloadBlob(data, `${slug}-${b.created_at.slice(0, 10)}.${b.path.split('.').pop()}`);
  });
  const check = (path: string) => api<Omit<Preview, 'path'>>('/backups/restore', { restaurant_id: rid, path, confirm: false }).then((p) => setPreview({ path, ...p }));
  const upload = useAction(async (f: File) => {
    if (f.size > 50 * 1024 * 1024) throw new Error('This file is too large to be a RasoiOS backup.');
    const path = `${rid}/uploads/${crypto.randomUUID()}.zip`;
    const { error } = await supabase.storage.from('backups').upload(path, f, { contentType: 'application/zip' });
    if (error) throw new Error(friendly({ message: error.message, code: '42501' }));
    await check(path);
  });
  const look = useAction(check);
  const restore = useAction(() => api('/backups/restore', { restaurant_id: rid, path: preview!.path, confirm: true }), {
    success: 'Your restaurant was restored',
    onDone: () => {
      setPreview(null);
      void queryClient.invalidateQueries();
    },
  });

  return (
    <>
      <PageHeader title="Backups" hint="Your menu, tables, customers, orders and bills in one file.">
        <input ref={file} type="file" accept=".zip,application/zip" hidden onChange={(e) => { if (e.target.files?.[0]) upload.mutate(e.target.files[0]); e.target.value = ''; }} />
        {!readOnly && <Button variant="secondary" loading={upload.isPending} onClick={() => file.current?.click()}><Upload /> Restore from a file</Button>}
        {subscription.features.includes('backups') ? <Button loading={create.isPending} onClick={() => create.mutate()}><DatabaseBackup /> Back up now</Button> : can('subscription:manage') && <Link className={buttonClass()} to="/app/subscription">Upgrade for backups</Link>}
      </PageHeader>
      <div className="mb-5"><Notice tone="neutral">A backup is also made every week. Download one from time to time and keep it outside RasoiOS. Staff accounts, passwords and photos are not inside.</Notice></div>

      {preview && (
        <Card className="mb-5 border-warn/50 p-5">
          <h2 className="text-lg font-semibold">Restore {preview.name}?</h2>
          <p className="mt-1 text-sm text-soft">
            From {formatDateTime(preview.created_at)}: {Object.entries(COUNTS).map(([k, label]) => `${preview.counts[k] ?? 0} ${label}`).join(', ')}.
          </p>
          <p className="mt-2 text-sm">Everything in the workspace now is replaced with this. A backup of the current data is made first, so you can go back.</p>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" onClick={() => setPreview(null)}>Cancel</Button>
            <Confirm title="Replace all current data?" action="Restore now" onConfirm={() => restore.mutateAsync()} trigger={<Button variant="danger" loading={restore.isPending}>Restore</Button>}>
              Orders and bills made after {formatDateTime(preview.created_at)} will no longer be in the workspace. Do this when the restaurant is closed.
            </Confirm>
          </div>
        </Card>
      )}

      <Loaded query={query}>
        {(list) =>
          list.length ? (
            <Card className="divide-y">
              {list.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <div className="min-w-40 flex-1">
                    <p className="font-medium">{formatDateTime(b.created_at)}</p>
                    <p className="text-soft">{b.record_count.toLocaleString('en-IN')} records, {bytes(b.size_bytes)}</p>
                  </div>
                  <Badge>{KIND[b.kind]}</Badge>
                  <Button size="sm" variant="secondary" disabled={download.isPending} onClick={() => download.mutate(b)}><Download /> Download</Button>
                  {b.kind !== 'ARCHIVE' && !readOnly && <Button size="sm" variant="ghost" disabled={look.isPending} onClick={() => look.mutate(b.path)}>Restore</Button>}
                </div>
              ))}
            </Card>
          ) : (
            <Empty icon={<DatabaseBackup />} title="No backups yet">Make your first one now. It takes a few seconds.</Empty>
          )
        }
      </Loaded>
    </>
  );
}
