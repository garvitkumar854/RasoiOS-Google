import { Download, ExternalLink, Pencil, Plus, Printer, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { DiningArea, DiningTable, ServiceCall } from '../../../shared/types';
import { OrderBadge } from '../../components/order';
import { Badge, Button, buttonClass, Confirm, Dialog, Empty, IconButton, Input, Loaded, PageHeader, Select, Switch } from '../../components/ui';
import { useAction, useAreas, useTables } from '../../lib/data';
import { cn, inr } from '../../lib/format';
import { useLive } from '../../lib/live';
import { tableUrl } from '../../lib/print';
import { CALL_KINDS } from '../../lib/calls';
import { CallList } from './Calls';
import { QrStudio } from './QrStudio';
import { useWorkspace } from '../../lib/session';
import { rpc, run, supabase } from '../../lib/supabase';
import { OrderDialog } from './OrderDialog';
import { Illustration } from '../../components/Illustration';

export default function Tables() {
  const { can, readOnly, subscription } = useWorkspace();
  const areas = useAreas();
  const tables = useTables();
  const { orders, calls } = useLive();
  const [studio, setStudio] = useState(false);
  const [adding, setAdding] = useState(false);
  const [area, setArea] = useState<DiningArea | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const edit = can('tables:write') && !readOnly;
  const open = tables.data?.find((t) => t.id === openId);

  return (
    <>
      <PageHeader title="Tables" hint={tables.data && `${tables.data.length}${subscription.max_tables ? ` of ${subscription.max_tables}` : ''} tables`}>
        {!!tables.data?.length && (
          <Button variant="secondary" onClick={() => setStudio(true)}>
            <Printer /> QR cards
          </Button>
        )}
        {edit && <Button variant="secondary" onClick={() => setArea('new')}><Plus /> Area</Button>}
        {edit && <Button onClick={() => setAdding(true)}><Plus /> Tables</Button>}
      </PageHeader>
      <Loaded
        query={{
          data: areas.data && tables.data && { areas: areas.data, tables: tables.data },
          error: areas.error ?? tables.error,
          refetch: () => void Promise.all([areas.refetch(), tables.refetch()]),
        }}
      >
        {(d) => (
          <div className="space-y-7">
            {!d.tables.length && (
              <Empty art={<Illustration name="table" />} title="Add your first tables" action={edit && <Button onClick={() => setAdding(true)}>Add tables</Button>}>
                Each table gets its own QR code that guests scan to order.
              </Empty>
            )}
            {d.areas.map((a) => {
              const list = d.tables.filter((t) => t.area_id === a.id);
              return (
                <section key={a.id}>
                  <div className="mb-2 flex items-center gap-1">
                    <h2 className="text-lg font-semibold">{a.name}</h2>
                    <span className="ml-1 text-sm text-soft">{list.length}</span>
                    {edit && <IconButton label={`Edit ${a.name}`} onClick={() => setArea(a)}><Pencil /></IconButton>}
                  </div>
                  {list.length > 0 ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {list.map((t) => {
                        const here = orders?.filter((o) => o.table_id === t.id) ?? [];
                        const ready = here.some((o) => o.status === 'READY');
                        const asking = calls.filter((c) => c.table_id === t.id);
                        return (
                          <button
                            key={t.id}
                            onClick={() => setOpenId(t.id)}
                            className={cn('lift flex min-h-28 flex-col justify-between rounded-2xl border bg-surface p-3.5 text-left shadow-xs hover:border-brand/40', here.length > 0 && 'border-warn/40 bg-warn-tint', ready && 'border-good/40 bg-good-tint', asking.some((c) => c.status === 'OPEN') && 'border-warn ring-2 ring-warn/25')}
                          >
                            <span className="flex w-full items-start justify-between gap-2">
                              <span className="font-display text-2xl leading-none font-bold">{t.number}</span>
                              {asking.length > 0 ? (
                                <CallBadge call={asking[0]} />
                              ) : (
                                !t.qr_enabled && <Badge>QR off</Badge>
                              )}
                            </span>
                            <span className="w-full text-sm">
                              {t.name && <span className="block truncate text-soft">{t.name}</span>}
                              {here.length ? (
                                <span className="font-medium">
                                  {ready ? 'Food is ready' : here.every((o) => o.status === 'SERVED') ? 'To be paid' : 'Ordered'} · {inr(here.reduce((n, o) => n + (o.bill?.total ?? o.subtotal), 0))}
                                </span>
                              ) : (
                                <span className="text-soft">Free · {t.capacity} seats</span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    d.tables.length > 0 && <p className="text-sm text-soft">No tables in this area.</p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Loaded>
      {adding && areas.data && <AddTables areas={areas.data} tables={tables.data ?? []} onClose={() => setAdding(false)} />}
      {area && <AreaForm area={area === 'new' ? null : area} used={area !== 'new' && Boolean(tables.data?.some((t) => t.area_id === area.id))} onClose={() => setArea(null)} />}
      {open && <TableDialog table={open} areas={areas.data ?? []} edit={edit} onClose={() => setOpenId(null)} />}
      {studio && <QrStudio onClose={() => setStudio(false)} />}
    </>
  );
}

/** "T1" for six tables gives T1 to T6. Numbers already taken are skipped. */
function nextNumbers(first: string, count: number, taken: string[]): string[] {
  const text = first.trim();
  const digits = text.match(/\d+$/)?.[0];
  if (!digits) return count === 1 ? [text] : nextNumbers(`${text}1`, count, taken);
  const used = new Set(taken.map((t) => t.toLowerCase()));
  const out: string[] = [];
  for (let n = Number(digits); out.length < count; n++) {
    const number = text.slice(0, -digits.length) + String(n).padStart(digits.length, '0');
    if (!used.has(number.toLowerCase())) out.push(number);
  }
  return out;
}

function AddTables({ areas, tables, onClose }: { areas: DiningArea[]; tables: DiningTable[]; onClose: () => void }) {
  const { rid } = useWorkspace();
  const [first, setFirst] = useState('T1');
  const [count, setCount] = useState(1);
  const numbers = first.trim() ? nextNumbers(first, Math.min(50, Math.max(1, count || 1)), tables.map((t) => t.number)) : [];
  const add = useAction((f: { area_id: string; capacity: number }) => run(supabase.from('dining_tables').insert(numbers.map((number) => ({ restaurant_id: rid, number, ...f })))), {
    refresh: ['tables', 'dashboard'],
    success: numbers.length === 1 ? 'Table added' : `${numbers.length} tables added`,
    onDone: onClose,
  });
  return (
    <Dialog open onClose={onClose} title="Add tables" footer={<Button type="submit" form="add-tables" loading={add.isPending} disabled={!numbers.length}>Add {numbers.length > 1 ? `${numbers.length} tables` : 'table'}</Button>}>
      <form
        id="add-tables"
        className="grid grid-cols-2 gap-4"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          add.mutate({ area_id: String(f.get('area')), capacity: Number(f.get('capacity')) });
        }}
      >
        <Input label="First number" value={first} onChange={(e) => setFirst(e.target.value)} maxLength={16} required autoFocus />
        <Input label="How many" type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} required />
        <Select label="Area" name="area">{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Input label="Seats at each" name="capacity" type="number" min={1} max={50} defaultValue={4} required />
        {numbers.length > 0 && <p className="col-span-2 text-sm text-soft">This adds {numbers.length > 3 ? `${numbers[0]} to ${numbers.at(-1)}` : numbers.join(', ')}.</p>}
      </form>
    </Dialog>
  );
}

function AreaForm({ area, used, onClose }: { area: DiningArea | null; used: boolean; onClose: () => void }) {
  const { rid } = useWorkspace();
  const areas = useAreas();
  const order = Math.max(0, ...(areas.data ?? []).map((a) => a.sort_order)) + 1;
  const save = useAction(
    (name: string) => run(area ? supabase.from('dining_areas').update({ name }).eq('id', area.id) : supabase.from('dining_areas').insert({ restaurant_id: rid, name, sort_order: order })),
    { refresh: ['areas'], success: 'Area saved', onDone: onClose }
  );
  const remove = useAction(() => run(supabase.from('dining_areas').delete().eq('id', area!.id)), { refresh: ['areas'], success: 'Area removed', onDone: onClose });
  return (
    <Dialog
      open
      onClose={onClose}
      title={area ? 'Edit area' : 'Add an area'}
      footer={
        <>
          {area && <Button variant="danger" className="mr-auto" disabled={used} loading={remove.isPending} onClick={() => remove.mutate()}>Remove</Button>}
          <Button type="submit" form="area" loading={save.isPending}>Save</Button>
        </>
      }
    >
      <form
        id="area"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(String(new FormData(e.currentTarget).get('name')).trim());
        }}
      >
        <Input label="Name" name="name" placeholder="Garden, First floor" defaultValue={area?.name} required maxLength={80} autoFocus hint={used ? 'Move or remove its tables before you remove the area.' : undefined} />
      </form>
    </Dialog>
  );
}

const CallBadge = ({ call }: { call: ServiceCall }) => {
  const Icon = CALL_KINDS[call.kind].icon;
  return (
    <Badge tone="warn" className={cn(call.status === 'OPEN' && 'animate-ring')}>
      <Icon /> {call.kind === 'BILL' ? 'Bill' : 'Calling'}
    </Badge>
  );
};

function TableDialog({ table: t, areas, edit, onClose }: { table: DiningTable; areas: DiningArea[]; edit: boolean; onClose: () => void }) {
  const { slug, can } = useWorkspace();
  const { orders, calls } = useLive();
  const asking = calls.filter((c) => c.table_id === t.id);
  const [studio, setStudio] = useState(false);
  const here = orders?.filter((o) => o.table_id === t.id) ?? [];
  const [order, setOrder] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [qr, setQr] = useState('');
  const url = tableUrl(slug, t.qr_token);
  useEffect(() => void QRCode.toDataURL(url, { width: 720, margin: 2, errorCorrectionLevel: 'M' }).then(setQr), [url]);

  const save = useAction((f: Partial<DiningTable>) => run(supabase.from('dining_tables').update(f).eq('id', t.id)), { refresh: ['tables'], success: 'Table saved', onDone: () => setEditing(false) });
  const rotate = useAction(() => rpc('rotate_table_qr', { p_table_id: t.id }), { refresh: ['tables'], success: 'New QR code made. Print it and replace the old one.' });
  const remove = useAction(() => run(supabase.from('dining_tables').delete().eq('id', t.id)), { refresh: ['tables', 'dashboard'], success: 'Table removed', onDone: onClose });

  if (order) return <OrderDialog id={order} onClose={() => setOrder(null)} />;
  if (studio) return <QrStudio only={t} onClose={() => setStudio(false)} />;
  if (editing)
    return (
      <Dialog open onClose={() => setEditing(false)} title={`Edit table ${t.number}`} footer={<Button type="submit" form="table" loading={save.isPending}>Save</Button>}>
        <form
          id="table"
          className="grid grid-cols-2 gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({ number: String(f.get('number')).trim(), name: String(f.get('name')).trim(), area_id: String(f.get('area')), capacity: Number(f.get('capacity')) });
          }}
        >
          <Input label="Number" name="number" defaultValue={t.number} required maxLength={20} />
          <Input label="Name (optional)" name="name" placeholder="Window" defaultValue={t.name} maxLength={60} />
          <Select label="Area" name="area" defaultValue={t.area_id}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          <Input label="Seats" name="capacity" type="number" min={1} max={50} defaultValue={t.capacity} required />
        </form>
      </Dialog>
    );

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Table ${t.number}`}
      hint={[t.name, `${t.capacity} seats`].filter(Boolean).join(' · ')}
      footer={
        (edit || can('orders:create')) && (
          <>
            {edit && <Button variant="secondary" className="mr-auto" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
            {edit && (
              <Confirm title={`Remove table ${t.number}?`} action="Remove table" onConfirm={() => remove.mutateAsync()} trigger={<Button variant="danger" disabled={here.length > 0}><Trash2 /> Remove</Button>}>
                Its QR code stops working. Past orders and bills stay.
              </Confirm>
            )}
            {can('orders:create') && <Link to={`/app/new-order?table=${t.id}`} className={buttonClass()}><Plus /> Take order</Link>}
          </>
        )
      }
    >
      <div className="space-y-5">
        {asking.length > 0 && (
          <div className="rounded-2xl border border-warn/30 bg-warn-tint/40 px-4 py-1">
            <CallList calls={asking} />
          </div>
        )}
        {here.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {here.map((o) => (
              <li key={o.id}>
                <button className="flex w-full items-center gap-3 px-4 py-3 text-sm hover:bg-sunken" onClick={() => setOrder(o.id)}>
                  <span className="font-medium">{o.order_number}</span>
                  <OrderBadge status={o.status} />
                  <span className="ml-auto tabular-nums">{inr(o.bill?.total ?? o.subtotal)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-5">
          {qr && <img src={qr} alt={`QR code for table ${t.number}`} className={cn('size-36 rounded-xl border', !t.qr_enabled && 'opacity-30')} />}
          <div className="min-w-48 flex-1 space-y-3">
            <p className="flex items-center gap-2 font-medium"><QrCode className="size-4" /> Guest QR code</p>
            <div className="flex flex-wrap gap-2">
              <a href={qr} download={`table-${t.number}.png`} className={buttonClass('secondary', 'sm')}><Download /> Download</a>
              <Button size="sm" variant="secondary" onClick={() => setStudio(true)}><Printer /> Print card</Button>
              <a href={url} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}><ExternalLink /> Open</a>
            </div>
            {edit && <Switch label="Guests can order with this code" checked={t.qr_enabled} disabled={save.isPending} onChange={(qr_enabled) => save.mutate({ qr_enabled })} />}
            {edit && (
              <Confirm title="Make a new QR code?" action="Make new code" onConfirm={() => rotate.mutateAsync()} trigger={<Button size="sm" variant="ghost" className="-ml-3"><RefreshCw /> Replace the code</Button>}>
                The printed code on this table stops working at once. Use this if someone is misusing it.
              </Confirm>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
