import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CreditCard, History, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { BillingCycle, Plan, SubscriptionState } from '../../../shared/types';
import { CycleSwitch, PlanCard, PlanCompare, PlanGrid } from '../../components/Plans';
import { Badge, Button, Card, Confirm, Loaded, Meter, Notice, PageHeader, Section, Skeleton, Tone } from '../../components/ui';
import { useAction, usePlans, usePlatform } from '../../lib/data';
import { daysUntil, formatDate, inr } from '../../lib/format';
import { useSession, useWorkspace } from '../../lib/session';
import { rpc, run, supabase } from '../../lib/supabase';

export const PLAN_STATE: Record<SubscriptionState, { label: string; tone: Tone }> = {
  TRIALING: { label: 'Free trial', tone: 'brand' },
  ACTIVE: { label: 'Active', tone: 'good' },
  GRACE: { label: 'Payment due', tone: 'warn' },
  EXPIRED: { label: 'Ended', tone: 'bad' },
  CANCELLED: { label: 'Cancelled', tone: 'bad' },
};

const EVENT: Record<string, string> = { TRIAL_STARTED: 'Trial started', CREATED: 'Workspace created', PLAN_REQUESTED: 'Plan requested', PAYMENT_CONFIRMED: 'Payment confirmed', TRIAL_EXTENDED: 'Trial extended', MOVED_TO_FREE: 'Moved to the free plan', MIGRATED: 'Moved to version 2', EXPIRED: 'Plan ended' };

const count = async (table: 'dining_tables' | 'memberships' | 'menu_items', rid: string) => {
  let q = supabase.from(table).select('id', { count: 'exact', head: true }).eq('restaurant_id', rid);
  if (table === 'memberships') q = q.eq('is_active', true);
  const { count: n, error } = await q;
  if (error) throw error;
  return n ?? 0;
};

/** What the restaurant uses against what its plan allows. */
function Usage() {
  const { rid, subscription: s } = useWorkspace();
  const used = useQuery({
    queryKey: ['usage', rid],
    staleTime: 60_000,
    queryFn: async () => {
      const [tables, staff, dishes] = await Promise.all([count('dining_tables', rid), count('memberships', rid), count('menu_items', rid)]);
      return { tables, staff, dishes };
    },
  });
  if (!used.data) return <Skeleton className="h-24" />;
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      <Meter label="Tables" used={used.data.tables} max={s.max_tables} />
      <Meter label="Staff accounts" used={used.data.staff} max={s.max_staff} />
      <Meter label="Dishes" used={used.data.dishes} max={s.max_menu_items} />
    </div>
  );
}

export default function Subscription() {
  const { rid, subscription: s } = useWorkspace();
  const { refresh } = useSession();
  const plans = usePlans();
  const platform = usePlatform();
  const [cycle, setCycle] = useState<BillingCycle>('MONTHLY');
  const events = useQuery({ queryKey: ['plan-events', rid], queryFn: () => run<{ id: string; event: string; plan_name: string; amount: number; note: string; created_at: string }[]>(supabase.from('subscription_events').select('*').eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(12)) });
  const request = useAction((id: string) => rpc('request_plan_change', { p_rid: rid, p_plan_id: id, p_cycle: cycle }), { refresh: ['plan-events', 'usage'], success: 'Done. See the next step at the top of this page.', onDone: () => void refresh() });
  const asked = plans.data?.find((p) => p.id === s.requested_plan_id);
  const left = s.ends_at ? daysUntil(s.ends_at) : null;
  const status = !s.ends_at
    ? 'This plan has no end date.'
    : s.state === 'EXPIRED'
      ? `Ended on ${formatDate(s.ends_at)}. Your data is safe and can still be viewed and exported.`
      : s.state === 'GRACE'
        ? `Ended on ${formatDate(s.ends_at)}. You can keep working for a few days while you renew.`
        : `${s.state === 'TRIALING' ? 'Free until' : 'Paid until'} ${formatDate(s.ends_at)}, ${left} ${left === 1 ? 'day' : 'days'} left.`;

  const action = (p: Plan) => {
    const current = p.id === s.plan_id;
    if (p.is_free && current) return <Button className="w-full" size="lg" variant="secondary" disabled>Your plan</Button>;
    if (p.is_free)
      return (
        <Confirm title="Move to the free plan?" action="Move to free" onConfirm={() => request.mutateAsync(p.id)} trigger={<Button className="w-full" size="lg" variant="secondary">Move to free</Button>}>
          This happens at once. The time left on your current plan is lost, and features outside the free plan stop working. Nothing is deleted.
        </Confirm>
      );
    return (
      <Button className="w-full" size="lg" variant={current || p.badge ? 'primary' : 'secondary'} disabled={p.id === s.requested_plan_id} loading={request.isPending && request.variables === p.id} onClick={() => request.mutate(p.id)}>
        {p.id === s.requested_plan_id ? 'Requested' : current ? (s.state === 'TRIALING' ? 'Keep this plan' : 'Renew') : 'Choose'}
      </Button>
    );
  };

  return (
    <>
      <PageHeader title="Subscription" hint="Your plan, what you use, and every plan side by side." />
      <div className="space-y-6">
        <Card className="relative overflow-hidden p-0">
          <div className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-brand/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-4">
              <span className="grid size-12 place-items-center rounded-2xl bg-brand bg-linear-to-br from-white/15 to-transparent text-on-brand shadow-md"><Sparkles className="size-6" /></span>
              <div>
                <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">{s.plan_name} <Badge tone={PLAN_STATE[s.state].tone} dot>{PLAN_STATE[s.state].label}</Badge></p>
                <p className="flex items-center gap-1.5 text-sm text-soft"><CalendarClock className="size-4" /> {status}</p>
              </div>
            </div>
          </div>
          <div className="relative border-t bg-sunken/30 p-5">
            <Usage />
          </div>
        </Card>
        {asked && (
          <Section title={`Waiting for your payment: ${asked.name}`} icon={<CreditCard />} hint="The plan starts as soon as we confirm the payment. Until then nothing changes.">
            <p className="text-sm whitespace-pre-line">{platform.data?.payment_instructions || 'We will contact you with the payment details.'}</p>
            {(platform.data?.support_phone || platform.data?.support_email) && <p className="mt-3 text-sm text-soft">Questions? {[platform.data.support_phone, platform.data.support_email].filter(Boolean).join(' or ')}</p>}
          </Section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <h2 className="text-xl font-semibold">Plans</h2>
          <CycleSwitch cycle={cycle} onChange={setCycle} plans={plans.data} />
        </div>
        <Loaded query={plans}>
          {(all) => {
            const list = all.filter((p) => p.is_active || p.id === s.plan_id);
            return (
              <>
                <PlanGrid plans={list} render={(p, prev) => <PlanCard plan={p} prev={prev} cycle={cycle} featured={Boolean(p.badge) && p.id !== s.plan_id} current={p.id === s.plan_id} action={action(p)} />} />
                <Notice tone="neutral">Choosing a paid plan sends a request. No money is taken automatically.</Notice>
                <details className="group">
                  <summary className="cursor-pointer list-none text-sm font-medium text-brand hover:underline [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">Compare every feature</span>
                    <span className="hidden group-open:inline">Hide the comparison</span>
                  </summary>
                  <div className="mt-4 animate-up"><PlanCompare plans={list} current={s.plan_id} /></div>
                </details>
              </>
            );
          }}
        </Loaded>
        {!!events.data?.length && (
          <Section title="History" icon={<History />}>
            <ol className="relative space-y-4 border-l pl-5 text-sm">
              {events.data.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-surface bg-brand" />
                  <p className="flex flex-wrap justify-between gap-x-4">
                    <b className="font-medium">{EVENT[e.event] ?? e.event.replaceAll('_', ' ').toLowerCase()}</b>
                    <span className="text-soft">{e.amount > 0 && `${inr(e.amount)} · `}{formatDate(e.created_at)}</span>
                  </p>
                  {(e.plan_name || e.note) && <p className="text-soft">{[e.plan_name, e.note].filter(Boolean).join(' · ')}</p>}
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>
    </>
  );
}
