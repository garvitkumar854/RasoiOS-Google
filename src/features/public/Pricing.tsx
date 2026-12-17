import { Check } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { BillingCycle } from '../../../shared/types';
import { buttonClass, Card, Loaded, Segmented, Skeleton } from '../../components/ui';
import { usePlans } from '../../lib/data';
import { cn, inr } from '../../lib/format';
import { planLimits } from '../../lib/plans';

const QUESTIONS = [
  { q: 'What happens when the trial ends?', a: 'You choose a plan. If you do nothing, the workspace becomes read-only after a few extra days. You can still see and export everything.' },
  { q: 'How do I pay?', a: 'Choose a plan inside RasoiOS and you will see our payment details. The plan starts once we confirm the payment. Nothing is charged automatically.' },
  { q: 'Is there a commission on orders or payments?', a: 'No. Guests pay you directly in cash, by card or to your UPI ID.' },
  { q: 'Can I change plans later?', a: 'Yes, at any time from the Subscription page.' },
];

export default function Pricing() {
  const plans = usePlans();
  const [cycle, setCycle] = useState<BillingCycle>('MONTHLY');
  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-4xl font-bold">Pricing</h1>
          <p className="mt-2 text-soft">A flat price for each restaurant. Every plan includes QR ordering and GST billing.</p>
        </div>
        <Segmented label="Billing period" value={cycle} onChange={setCycle} options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly' }]} />
      </div>
      <div className="mt-10">
        <Loaded query={plans} skeleton={<Skeleton className="h-96" />}>
          {(list) => (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {list.map((p) => {
                const yearly = cycle === 'YEARLY';
                const saved = p.monthly_price * 12 - p.yearly_price;
                return (
                  <Card key={p.id} className={cn('flex flex-col p-6', p.code === 'STARTER' && 'border-brand')}>
                    <h2 className="text-lg font-semibold">{p.name}</h2>
                    <p className="mt-1 min-h-10 text-sm text-soft">{p.tagline}</p>
                    <p className="mt-5 text-3xl font-semibold tracking-tight">{p.is_free ? 'Free' : inr(yearly ? p.yearly_price : p.monthly_price)}</p>
                    <p className="text-sm text-soft">{p.is_free ? 'No end date' : yearly ? `a year${saved > 0 ? `, ${inr(saved)} less than monthly` : ''}` : 'a month'}</p>
                    <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                      {planLimits(p).map((l) => <li key={l} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-good" /> {l}</li>)}
                    </ul>
                    <Link to="/register" className={buttonClass(p.code === 'STARTER' ? 'primary' : 'secondary', 'md', 'mt-8 w-full')}>{p.is_free ? 'Start free' : p.trial_days ? `Try free for ${p.trial_days} days` : 'Create account'}</Link>
                  </Card>
                );
              })}
            </div>
          )}
        </Loaded>
      </div>
      <section className="mt-16 max-w-3xl">
        <h2 className="text-2xl font-bold">Questions</h2>
        <div className="mt-5 divide-y border-y">
          {QUESTIONS.map((x) => (
            <details key={x.q} className="group py-4">
              <summary className="flex items-center justify-between font-medium">{x.q}<span className="text-xl text-soft transition-transform group-open:rotate-45" aria-hidden>+</span></summary>
              <p className="mt-2 text-soft">{x.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
