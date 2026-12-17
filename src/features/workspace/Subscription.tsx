import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import type { BillingCycle, SubscriptionState } from '../../../shared/types';
import { Badge, Button, Card, Confirm, Loaded, Notice, PageHeader, Section, Segmented, Tone } from '../../components/ui';
import { useAction, usePlans, usePlatform } from '../../lib/data';
import { cn, daysUntil, formatDate, inr } from '../../lib/format';
import { planLimits } from '../../lib/plans';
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

export default function Subscription() {
  const { rid, subscription: s } = useWorkspace();
  const { refresh } = useSession();
  const plans = usePlans();
  const platform = usePlatform();
  const [cycle, setCycle] = useState<BillingCycle>('MONTHLY');
  const events = useQuery({ queryKey: ['plan-events', rid], queryFn: () => run<{ id: string; event: string; plan_name: string; amount: number; note: string; created_at: string }[]>(supabase.from('subscription_events').select('*').eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(12)) });
  const request = useAction((id: string) => rpc('request_plan_change', { p_rid: rid, p_plan_id: id, p_cycle: cycle }), { refresh: ['plan-events'], success: 'Done. See the next step at the top of this page.', onDone: () => void refresh() });
  const asked = plans.data?.find((p) => p.id === s.requested_plan_id);
  const left = s.ends_at ? daysUntil(s.ends_at) : null;

  return (
    <>
      <PageHeader title="Subscription" />
      <div className="space-y-5">
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="flex items-center gap-2 text-lg font-semibold">{s.plan_name} <Badge tone={PLAN_STATE[s.state].tone}>{PLAN_STATE[s.state].label}</Badge></p>
            <p className="text-sm text-soft">
              {!s.ends_at ? 'This plan has no end date.' : s.state === 'EXPIRED' ? `Ended on ${formatDate(s.ends_at)}. Your data is safe and can still be viewed and exported.` : s.state === 'GRACE' ? `Ended on ${formatDate(s.ends_at)}. You can keep working for a few days while you renew.` : `${s.state === 'TRIALING' ? 'Free until' : 'Paid until'} ${formatDate(s.ends_at)}, ${left} ${left === 1 ? 'day' : 'days'} left.`}
            </p>
          </div>
        </Card>
        {asked && (
          <Section title={`Waiting for your payment: ${asked.name}`} hint="The plan starts as soon as we confirm the payment. Until then nothing changes.">
            <p className="text-sm whitespace-pre-line">{platform.data?.payment_instructions || 'We will contact you with the payment details.'}</p>
            {(platform.data?.support_phone || platform.data?.support_email) && <p className="mt-3 text-sm text-soft">Questions? {[platform.data.support_phone, platform.data.support_email].filter(Boolean).join(' or ')}</p>}
          </Section>
        )}
        <div className="flex items-center justify-between gap-3 pt-2">
          <h2 className="text-xl font-semibold">Plans</h2>
          <Segmented label="Billing period" value={cycle} onChange={setCycle} options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly' }]} />
        </div>
        <Loaded query={plans}>
          {(list) => (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {list.map((p) => {
                const current = p.id === s.plan_id;
                const price = cycle === 'YEARLY' ? p.yearly_price : p.monthly_price;
                return (
                  <Card key={p.id} className={cn('flex flex-col p-5', current && 'border-brand')}>
                    <h3 className="font-semibold">{p.name}</h3>
                    <p className="mt-0.5 min-h-10 text-sm text-soft">{p.tagline}</p>
                    <p className="mt-3 text-2xl font-semibold">{p.is_free ? 'Free' : inr(price)}<span className="text-sm font-normal text-soft">{!p.is_free && (cycle === 'YEARLY' ? ' a year' : ' a month')}</span></p>
                    <ul className="mt-4 flex-1 space-y-2 text-sm">{planLimits(p).map((l) => <li key={l} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-good" /> {l}</li>)}</ul>
                    <div className="mt-5">
                      {p.is_free && current ? (
                        <Button className="w-full" variant="secondary" disabled>Your plan</Button>
                      ) : p.is_free ? (
                        <Confirm title="Move to the free plan?" action="Move to free" onConfirm={() => request.mutateAsync(p.id)} trigger={<Button className="w-full" variant="secondary">Move to free</Button>}>
                          This happens at once. The time left on your current plan is lost, and the kitchen board is not included.
                        </Confirm>
                      ) : (
                        <Button className="w-full" variant={current ? 'primary' : 'secondary'} disabled={p.id === s.requested_plan_id} loading={request.isPending && request.variables === p.id} onClick={() => request.mutate(p.id)}>
                          {p.id === s.requested_plan_id ? 'Requested' : current ? (s.state === 'TRIALING' ? 'Keep this plan' : 'Renew') : 'Choose'}
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </Loaded>
        <Notice tone="neutral">Choosing a paid plan sends a request. No money is taken automatically.</Notice>
        {!!events.data?.length && (
          <Section title="History">
            <ul className="-my-2 divide-y text-sm">
              {events.data.map((e) => (
                <li key={e.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                  <span><b className="font-medium">{EVENT[e.event] ?? e.event.replaceAll('_', ' ').toLowerCase()}</b> <span className="text-soft">{[e.plan_name, e.note].filter(Boolean).join(' · ')}</span></span>
                  <span className="text-soft">{e.amount > 0 && `${inr(e.amount)} · `}{formatDate(e.created_at)}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}
