import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Plan } from '../../../shared/types';
import { Badge, Button, Card, Dialog, Input, Loaded, PageHeader, Switch } from '../../components/ui';
import { useAction, usePlans } from '../../lib/data';
import { inr } from '../../lib/format';
import { planLimits } from '../../lib/plans';
import { run, supabase } from '../../lib/supabase';

export default function Plans() {
  const query = usePlans();
  const [form, setForm] = useState<Partial<Plan> | null>(null);
  return (
    <>
      <PageHeader title="Plans" hint="Changes show on the website at once. Restaurants keep the time they already paid for.">
        <Button onClick={() => setForm({})}><Plus /> Plan</Button>
      </PageHeader>
      <Loaded query={query}>
        {(list) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {list.map((p) => (
              <Card key={p.id} className="flex flex-col p-5 text-sm">
                <p className="flex items-center justify-between gap-2 text-base font-semibold">{p.name} {!p.is_active && <Badge>Hidden</Badge>}</p>
                <p className="mt-1">{p.is_free ? 'Free' : `${inr(p.monthly_price)} a month, ${inr(p.yearly_price)} a year`}</p>
                <ul className="mt-3 flex-1 space-y-1 text-soft">
                  {planLimits(p).map((l) => <li key={l}>{l}</li>)}
                  {p.trial_days > 0 && <li>{p.trial_days}-day trial</li>}
                </ul>
                <Button className="mt-4" size="sm" variant="secondary" onClick={() => setForm(p)}>Edit</Button>
              </Card>
            ))}
          </div>
        )}
      </Loaded>
      {form && <PlanForm plan={form} order={query.data?.length ?? 0} onClose={() => setForm(null)} />}
    </>
  );
}

function PlanForm({ plan, order, onClose }: { plan: Partial<Plan>; order: number; onClose: () => void }) {
  const [on, setOn] = useState({ has_kds: plan.has_kds ?? true, has_backups: plan.has_backups ?? true, is_active: plan.is_active ?? true });
  const save = useAction(
    (f: Partial<Plan>) => run(plan.id ? supabase.from('plans').update(f).eq('id', plan.id) : supabase.from('plans').insert({ ...f, code: `PLAN_${crypto.randomUUID().slice(0, 8).toUpperCase()}`, sort_order: order })),
    { refresh: ['plans'], success: 'Plan saved', onDone: onClose }
  );
  return (
    <Dialog open onClose={onClose} title={plan.id ? `Edit ${plan.name}` : 'Add a plan'} footer={<Button type="submit" form="plan" loading={save.isPending}>Save</Button>}>
      <form
        id="plan"
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const n = (k: string) => Number(f.get(k) || 0);
          save.mutate({
            name: String(f.get('name')).trim(),
            tagline: String(f.get('tagline')).trim(),
            max_tables: n('tables') || null,
            max_staff: n('staff') || null,
            ...(!plan.is_free && { monthly_price: n('monthly'), yearly_price: n('yearly'), trial_days: n('trial') }),
            ...on,
          });
        }}
      >
        <Input wrapClass="col-span-2" label="Name" name="name" defaultValue={plan.name} required maxLength={60} />
        <Input wrapClass="col-span-2" label="Short description" name="tagline" defaultValue={plan.tagline} maxLength={120} />
        {!plan.is_free && (
          <>
            <Input label="Price a month in ₹" name="monthly" type="number" min={0} step="0.01" defaultValue={plan.monthly_price} required />
            <Input label="Price a year in ₹" name="yearly" type="number" min={0} step="0.01" defaultValue={plan.yearly_price} required />
            <Input wrapClass="col-span-2" label="Free trial in days" name="trial" type="number" min={0} max={90} defaultValue={plan.trial_days ?? 14} required />
          </>
        )}
        <Input label="Tables" name="tables" type="number" min={1} defaultValue={plan.max_tables ?? ''} hint="Empty means unlimited" />
        <Input label="Staff accounts" name="staff" type="number" min={1} defaultValue={plan.max_staff ?? ''} hint="Empty means unlimited" />
        <div className="col-span-2 space-y-4">
          <Switch label="Kitchen board" checked={on.has_kds} onChange={(has_kds) => setOn({ ...on, has_kds })} />
          <Switch label="Backups" checked={on.has_backups} onChange={(has_backups) => setOn({ ...on, has_backups })} />
          <Switch label="Offer this plan" hint="Turn off to hide it. Restaurants already on it are not affected." checked={on.is_active} onChange={(is_active) => setOn({ ...on, is_active })} />
        </div>
      </form>
    </Dialog>
  );
}
