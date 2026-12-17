import { FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminRestaurant, BillingCycle } from '../../../shared/types';
import { Badge, Button, Card, Dialog, Empty, Input, Loaded, PageHeader, Segmented, Select, Textarea } from '../../components/ui';
import { useAction, usePlans } from '../../lib/data';
import { ago, formatDate, plural } from '../../lib/format';
import { api, rpc } from '../../lib/supabase';
import { PasswordCard } from '../workspace/Staff';
import { PLAN_STATE } from '../workspace/Subscription';
import { SearchBox } from '../workspace/TakeOrder';
import { useOverview } from './Admin';

type Show = 'all' | 'paid' | 'trial' | 'ended';

const SHOW: Record<Show, (r: AdminRestaurant) => boolean> = {
  all: () => true,
  paid: (r) => !r.is_free && ['ACTIVE', 'GRACE'].includes(r.state),
  trial: (r) => r.state === 'TRIALING',
  ended: (r) => ['EXPIRED', 'CANCELLED'].includes(r.state) || r.status === 'SUSPENDED',
};

export default function Restaurants() {
  const query = useOverview();
  const [params, setParams] = useSearchParams();
  const [find, setFind] = useState('');
  const [show, setShow] = useState<Show>('all');
  const text = find.trim().toLowerCase();
  return (
    <>
      <PageHeader title="Restaurants">
        <SearchBox label="Name, city, email or phone" value={find} onChange={setFind} />
      </PageHeader>
      <Segmented
        label="Show"
        className="mb-4 w-fit"
        value={show}
        onChange={setShow}
        options={[{ value: 'all', label: 'All' }, { value: 'paid', label: 'Paying' }, { value: 'trial', label: 'On trial' }, { value: 'ended', label: 'Ended or suspended' }]}
      />
      <Loaded query={query}>
        {(d) => {
          const rows = d.restaurants.filter((r) => SHOW[show](r) && `${r.name} ${r.city} ${r.owner?.email} ${r.phone}`.toLowerCase().includes(text));
          const open = d.restaurants.find((r) => r.id === params.get('open'));
          return (
            <>
              {rows.length ? (
                <Card className="divide-y overflow-hidden">
                  {rows.map((r) => (
                    <button key={r.id} onClick={() => setParams({ open: r.id })} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-sunken">
                      <span className="min-w-48 flex-1">
                        <span className="block font-medium">{r.name}</span>
                        <span className="block text-soft">{[r.city, r.owner?.full_name].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="text-soft max-md:hidden">{plural(r.tables, 'table')}, {r.staff} staff</span>
                      <span className="text-soft max-md:hidden">Active {ago(r.last_active_at)}</span>
                      {r.requested_plan_id && <Badge tone="brand">Plan request</Badge>}
                      {r.status === 'SUSPENDED' ? <Badge tone="bad">Suspended</Badge> : <Badge tone={PLAN_STATE[r.state].tone}>{r.is_free ? 'Free plan' : PLAN_STATE[r.state].label}</Badge>}
                    </button>
                  ))}
                </Card>
              ) : (
                <Empty title="No restaurants found" />
              )}
              {open && <Detail key={open.id} r={open} onClose={() => setParams({})} />}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

type Job = 'payment' | 'trial' | 'message' | 'status' | 'delete';

function Detail({ r, onClose }: { r: AdminRestaurant; onClose: () => void }) {
  const plans = usePlans();
  const paid = plans.data?.filter((p) => !p.is_free) ?? [];
  const [job, setJob] = useState<Job>(r.requested_plan_id || r.is_free || r.state === 'ACTIVE' ? 'payment' : 'trial');
  const [planId, setPlanId] = useState(r.requested_plan_id ?? (r.is_free ? '' : r.plan_id));
  const [cycle, setCycle] = useState<BillingCycle>(r.requested_cycle ?? r.billing_cycle);
  const [secret, setSecret] = useState('');
  const plan = paid.find((p) => p.id === planId) ?? paid[0];
  const act = useAction((a: { fn: string; args: object }) => rpc(a.fn, { p_rid: r.id, ...a.args }), { refresh: ['admin', 'audit'], success: 'Done', onDone: onClose });
  const reset = useAction(() => api<{ password: string }>('/admin/reset-password', { user_id: r.owner!.id }), { onDone: (x) => setSecret(x.password) });
  const suspend = r.status === 'ACTIVE';

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '').trim();
    const calls: Record<Job, { fn: string; args: object }> = {
      payment: { fn: 'admin_record_subscription', args: { p_plan_id: plan?.id, p_cycle: cycle, p_amount: Number(v('amount')), p_reference: v('reference') } },
      trial: { fn: 'admin_extend_trial', args: { p_days: Number(v('days')) } },
      message: { fn: 'admin_notify', args: { p_title: v('title'), p_message: v('message'), p_category: 'SYSTEM' } },
      status: { fn: 'admin_set_restaurant_status', args: { p_status: suspend ? 'SUSPENDED' : 'ACTIVE', p_reason: v('reason') } },
      delete: { fn: 'admin_delete_restaurant', args: { p_confirm_slug: v('slug') } },
    };
    act.mutate(calls[job]);
  }

  const facts: [string, string | undefined][] = [
    ['Plan', `${r.plan_name} (${PLAN_STATE[r.state].label.toLowerCase()})`],
    ['Until', r.ends_at ? formatDate(r.ends_at) : 'No end date'],
    ['Asked for', r.requested_plan_id ? `${plans.data?.find((p) => p.id === r.requested_plan_id)?.name ?? ''}, ${r.requested_cycle?.toLowerCase()}` : undefined],
    ['Owner', r.owner?.full_name],
    ['Owner email', r.owner?.email],
    ['Phone', r.phone],
    ['City', r.city],
    ['Size', `${plural(r.tables, 'table')}, ${r.staff} staff`],
    ['Joined', formatDate(r.created_at)],
    ['Last active', ago(r.last_active_at)],
  ];
  const action: Record<Job, string> = { payment: 'Record and start plan', trial: 'Extend trial', message: 'Send', status: suspend ? 'Suspend' : 'Reactivate', delete: 'Delete restaurant' };

  if (secret && r.owner) return <PasswordCard name={r.owner.full_name} email={r.owner.email} password={secret} onClose={() => setSecret('')} />;
  return (
    <Dialog open wide onClose={onClose} title={r.name} hint={r.slug}>
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <dl className="space-y-2.5 text-sm">
            {facts.map(([k, v]) => v && (
              <div key={k} className="flex justify-between gap-4">
                <dt className="shrink-0 text-soft">{k}</dt>
                <dd className="text-right font-medium break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {r.owner && <Button variant="secondary" size="sm" className="mt-5" loading={reset.isPending} onClick={() => reset.mutate()}>New password for the owner</Button>}
        </div>
        <form onSubmit={submit} className="h-fit space-y-4 rounded-xl bg-sunken p-4">
          <Select label="What do you want to do?" value={job} onChange={(e) => setJob(e.target.value as Job)}>
            <option value="payment">Record a payment</option>
            <option value="trial">Extend the trial</option>
            <option value="message">Send a notification</option>
            <option value="status">{suspend ? 'Suspend' : 'Reactivate'}</option>
            <option value="delete">Delete</option>
          </Select>
          {job === 'payment' && (
            <>
              <Select label="Plan" value={plan?.id} onChange={(e) => setPlanId(e.target.value)}>{paid.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
              <Select label="Period" value={cycle} onChange={(e) => setCycle(e.target.value as BillingCycle)}>
                <option value="MONTHLY">One month</option>
                <option value="YEARLY">One year</option>
              </Select>
              <Input key={`${plan?.id}${cycle}`} label="Amount received in ₹" name="amount" type="number" min={0} step="0.01" required defaultValue={cycle === 'YEARLY' ? plan?.yearly_price : plan?.monthly_price} />
              <Input label="Payment reference" name="reference" maxLength={100} placeholder="UPI or bank reference" />
            </>
          )}
          {job === 'trial' && <Input label="Days to add" name="days" type="number" min={1} max={90} defaultValue={7} required />}
          {job === 'message' && (
            <>
              <Input label="Title" name="title" required maxLength={150} />
              <Textarea label="Message" name="message" maxLength={1000} />
            </>
          )}
          {job === 'status' && <Input label="Reason, shown to the restaurant" name="reason" maxLength={300} required />}
          {job === 'delete' && (
            <>
              <p className="text-sm text-bad">This deletes the menu, orders, bills, customers and backups for good.</p>
              <Input label={`Type ${r.slug} to confirm`} name="slug" autoComplete="off" required />
            </>
          )}
          <Button type="submit" className="w-full" variant={job === 'delete' || (job === 'status' && suspend) ? 'danger' : 'primary'} loading={act.isPending}>{action[job]}</Button>
        </form>
      </div>
    </Dialog>
  );
}
