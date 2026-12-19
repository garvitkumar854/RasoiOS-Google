import { Percent, Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import type { Offer } from '../../../shared/types';
import { Badge, Button, Card, Confirm, Dialog, Empty, Input, Loaded, PageHeader, Segmented, Select, Switch } from '../../components/ui';
import { Upgrade } from '../../components/Upgrade';
import { useAction, useCategories } from '../../lib/data';
import { dayIn, dayStart, formatDay, inr } from '../../lib/format';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';

function state(o: Offer): { label: string; tone: 'good' | 'neutral' | 'warn' } {
  if (!o.is_active) return { label: 'Off', tone: 'neutral' };
  if (Date.parse(o.ends_at) < Date.now()) return { label: 'Ended', tone: 'neutral' };
  if (Date.parse(o.starts_at) > Date.now()) return { label: 'Starts later', tone: 'warn' };
  return { label: 'Active', tone: 'good' };
}

function OffersScreen() {
  const { rid, can, readOnly } = useWorkspace();
  const query = useQuery({ queryKey: ['offers', rid], queryFn: () => run<Offer[]>(supabase.from('offers').select('*').eq('restaurant_id', rid).order('ends_at', { ascending: false })) });
  const categories = useCategories();
  const [form, setForm] = useState<Offer | 'new' | null>(null);
  const edit = can('offers:write') && !readOnly;
  return (
    <>
      <PageHeader title="Offers" hint="Discount codes that staff apply to a bill.">
        {edit && <Button onClick={() => setForm('new')}><Plus /> Offer</Button>}
      </PageHeader>
      <Loaded query={query}>
        {(list) =>
          list.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((o) => (
                <Card key={o.id} className="flex flex-col gap-3 p-4">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md border border-dashed border-brand/50 bg-brand-tint px-2 py-1 text-sm font-semibold text-brand">{o.code}</span>
                    <Badge tone={state(o).tone}>{state(o).label}</Badge>
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{o.title}</p>
                    <p className="text-sm text-soft">
                      {o.discount_type === 'FIXED' ? `${inr(o.discount_value)} off` : `${o.discount_value}% off`}
                      {o.category_id && ` ${categories.data?.find((c) => c.id === o.category_id)?.name ?? 'one category'}`}
                      {o.min_order > 0 && `, orders over ${inr(o.min_order)}`}
                    </p>
                    <p className="text-sm text-soft">{formatDay(o.starts_at)} to {formatDay(o.ends_at)}</p>
                  </div>
                  {edit && <Button size="sm" variant="secondary" onClick={() => setForm(o)}>Edit</Button>}
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon={<Percent />} title="No offers yet" action={edit && <Button onClick={() => setForm('new')}>Create an offer</Button>}>For example LUNCH10 for 10% off, or STAFF100 for a free staff meal.</Empty>
          )
        }
      </Loaded>
      {form && <OfferForm offer={form === 'new' ? null : form} onClose={() => setForm(null)} />}
    </>
  );
}

function OfferForm({ offer, onClose }: { offer: Offer | null; onClose: () => void }) {
  const { rid, timezone } = useWorkspace();
  const categories = useCategories();
  const [type, setType] = useState(offer?.discount_type ?? 'PERCENTAGE');
  const [active, setActive] = useState(offer?.is_active ?? true);
  const save = useAction((f: Partial<Offer>) => run(offer ? supabase.from('offers').update(f).eq('id', offer.id) : supabase.from('offers').insert({ ...f, restaurant_id: rid })), { refresh: ['offers'], success: 'Offer saved', onDone: onClose });
  const remove = useAction(() => run(supabase.from('offers').delete().eq('id', offer!.id)), { refresh: ['offers'], success: 'Offer removed', onDone: onClose });
  const day = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(iso));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    save.mutate({
      code: text('code').toUpperCase().replace(/\s+/g, ''),
      title: text('title'),
      discount_type: type,
      discount_value: Number(text('discount_value')),
      min_order: Number(text('min_order')) || 0,
      category_id: text('category_id') || null,
      // An offer runs from the start of the first day to the end of the last day.
      starts_at: dayStart(text('from'), timezone).toISOString(),
      ends_at: new Date(dayStart(text('to'), timezone, 1).getTime() - 1000).toISOString(),
      is_active: active,
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={offer ? 'Edit offer' : 'Create an offer'}
      footer={
        <>
          {offer && <Confirm title={`Remove ${offer.code}?`} action="Remove offer" onConfirm={() => remove.mutateAsync()} trigger={<Button variant="danger" className="mr-auto">Remove</Button>}>Bills that already used it do not change.</Confirm>}
          <Button type="submit" form="offer" loading={save.isPending}>Save</Button>
        </>
      }
    >
      <form id="offer" onSubmit={submit} className="grid grid-cols-2 gap-4">
        <Input label="Code" name="code" className="uppercase" defaultValue={offer?.code} placeholder="LUNCH10" required minLength={2} maxLength={30} />
        <Input label="Title" name="title" defaultValue={offer?.title} placeholder="Lunch special" required minLength={2} maxLength={100} />
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Discount</p>
          <Segmented label="Discount type" className="w-fit" value={type} onChange={setType} options={[{ value: 'PERCENTAGE', label: 'Percent' }, { value: 'FIXED', label: 'Rupees' }]} />
        </div>
        <Input label={type === 'FIXED' ? 'Amount in ₹' : 'Percent'} name="discount_value" type="number" min="0.01" step="0.01" max={type === 'FIXED' ? undefined : 100} defaultValue={offer?.discount_value} required />
        <Input label="Minimum order in ₹" name="min_order" type="number" min="0" step="0.01" defaultValue={offer?.min_order ?? 0} />
        <Select label="Applies to" name="category_id" defaultValue={offer?.category_id ?? ''}>
          <option value="">Whole order</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}
        </Select>
        <Input label="First day" name="from" type="date" defaultValue={offer ? day(offer.starts_at) : dayIn(timezone)} required />
        <Input label="Last day" name="to" type="date" defaultValue={offer ? day(offer.ends_at) : dayIn(timezone, 30)} required />
        <div className="col-span-2"><Switch label="Offer is on" checked={active} onChange={setActive} /></div>
      </form>
    </Dialog>
  );
}

/** Shown only on plans that include offers. */
export default function Offers() {
  const { has } = useWorkspace();
  if (has('offers')) return <OffersScreen />;
  return (
    <>
      <PageHeader title="Offers" />
      <Upgrade feature="offers">Run happy hours and festival discounts with codes that apply on the bill, with start and end dates</Upgrade>
    </>
  );
}
