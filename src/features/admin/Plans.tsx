import { Check, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Feature, FEATURES } from '../../../shared/plans';
import type { Plan } from '../../../shared/types';
import { Badge, Button, Card, Dialog, Input, Loaded, PageHeader, Switch } from '../../components/ui';
import { useAction, usePlans } from '../../lib/data';
import { cn, inr } from '../../lib/format';
import { planLimits } from '../../lib/plans';
import { run, supabase } from '../../lib/supabase';

export default function Plans() {
  const query = usePlans();
  const [form, setForm] = useState<Partial<Plan> | null>(null);
  return (
    <>
      <PageHeader title="Plans" hint="Changes show on the website at once. Restaurants keep the time they already paid for.">
        <Button onClick={() => setForm({ features: ['qr_ordering'] })}><Plus /> Plan</Button>
      </PageHeader>
      <Loaded query={query}>
        {(list) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {list.map((p) => (
              <Card key={p.id} className="flex flex-col p-5 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-display text-base font-semibold">
                  {p.name} {!p.is_active && <Badge>Hidden</Badge>} {p.badge && <Badge tone="brand">{p.badge}</Badge>}
                </p>
                <p className="mt-1">{p.is_free ? 'Free' : `${inr(p.monthly_price)} a month, ${inr(p.yearly_price)} a year`}</p>
                <ul className="mt-3 space-y-1 text-soft">
                  {planLimits(p).map((l) => <li key={l}>{l}</li>)}
                  {p.trial_days > 0 && !p.is_free && <li>{p.trial_days}-day trial</li>}
                </ul>
                <ul className="mt-3 flex-1 space-y-1">
                  {FEATURES.map((f) => (
                    <li key={f.code} className={cn('flex items-center gap-2', !p.features.includes(f.code) && 'text-soft/70')}>
                      {p.features.includes(f.code) ? <Check className="size-3.5 text-good" /> : <Minus className="size-3.5" />} {f.name}
                    </li>
                  ))}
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
  const [features, setFeatures] = useState<Feature[]>(plan.features ?? []);
  const [active, setActive] = useState(plan.is_active ?? true);
  const save = useAction(
    (f: Partial<Plan>) => run(plan.id ? supabase.from('plans').update(f).eq('id', plan.id) : supabase.from('plans').insert({ ...f, code: `PLAN_${crypto.randomUUID().slice(0, 8).toUpperCase()}`, sort_order: order })),
    { refresh: ['plans'], success: 'Plan saved', onDone: onClose }
  );
  const flip = (code: Feature, on: boolean) => setFeatures((list) => (on ? [...list, code] : list.filter((c) => c !== code)));
  return (
    <Dialog wide open onClose={onClose} title={plan.id ? `Edit ${plan.name}` : 'Add a plan'} hint="A hidden plan does not show on the website, but you can still put a restaurant on it when you record a payment." footer={<Button type="submit" form="plan" loading={save.isPending}>Save</Button>}>
      <form
        id="plan"
        className="grid gap-6 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const n = (k: string) => Number(f.get(k) || 0);
          save.mutate({
            name: String(f.get('name')).trim(),
            tagline: String(f.get('tagline')).trim(),
            badge: String(f.get('badge')).trim(),
            max_tables: n('tables') || null,
            max_staff: n('staff') || null,
            max_menu_items: n('dishes') || null,
            ...(!plan.is_free && { monthly_price: n('monthly'), yearly_price: n('yearly'), trial_days: n('trial') }),
            features: FEATURES.map((x) => x.code).filter((c) => features.includes(c)),
            is_active: active,
          });
        }}
      >
        <div className="grid grid-cols-2 content-start gap-4">
          <Input wrapClass="col-span-2" label="Name" name="name" defaultValue={plan.name} required maxLength={60} />
          <Input wrapClass="col-span-2" label="Short description" name="tagline" defaultValue={plan.tagline} maxLength={120} />
          <Input wrapClass="col-span-2" label="Label on the card" name="badge" defaultValue={plan.badge} maxLength={30} placeholder="Most popular" hint="Optional. Highlights this plan on the pricing page." />
          {!plan.is_free && (
            <>
              <Input label="Price a month in ₹" name="monthly" type="number" min={0} step="0.01" defaultValue={plan.monthly_price} required />
              <Input label="Price a year in ₹" name="yearly" type="number" min={0} step="0.01" defaultValue={plan.yearly_price} required />
              <Input wrapClass="col-span-2" label="Free trial in days" name="trial" type="number" min={0} max={90} defaultValue={plan.trial_days ?? 14} required />
            </>
          )}
        </div>
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <Input label="Tables" name="tables" type="number" min={1} defaultValue={plan.max_tables ?? ''} placeholder="∞" />
            <Input label="Staff" name="staff" type="number" min={1} defaultValue={plan.max_staff ?? ''} placeholder="∞" />
            <Input label="Dishes" name="dishes" type="number" min={1} defaultValue={plan.max_menu_items ?? ''} placeholder="∞" />
            <p className="col-span-3 -mt-1 text-xs text-soft">Leave empty for unlimited. Lowering a limit never removes anything; it only stops adding more.</p>
          </div>
          <fieldset className="space-y-3 rounded-xl border p-4">
            <legend className="px-1 text-sm font-medium">Included</legend>
            {FEATURES.map((x) => <Switch key={x.code} label={x.name} hint={x.detail} checked={features.includes(x.code)} onChange={(on) => flip(x.code, on)} />)}
          </fieldset>
          <Switch label="Offer this plan" hint="Shows it on the website and lets owners choose it. Restaurants already on it are not affected." checked={active} onChange={setActive} />
        </div>
      </form>
    </Dialog>
  );
}
