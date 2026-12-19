import { ArrowRight, Building2, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { BillingCycle } from '../../../shared/types';
import { CycleSwitch, PlanCard, PlanCompare, PlanGrid } from '../../components/Plans';
import { buttonClass, Loaded, Skeleton } from '../../components/ui';
import { usePlans } from '../../lib/data';
import { Accent, Faq, SectionHead } from './parts';

const QUESTIONS = [
  { q: 'What happens when the trial ends?', a: 'You choose a plan. If you do nothing, the workspace becomes read-only after a few extra days. You can still see and export everything.' },
  { q: 'How do I pay?', a: 'Choose a plan inside RasoiOS and you will see our payment details. The plan starts once we confirm the payment. Nothing is charged automatically.' },
  { q: 'Is there a commission on orders or payments?', a: 'No. Guests pay you directly in cash, by card or to your UPI ID.' },
  { q: 'Can I change plans later?', a: 'Yes, at any time from the Subscription page. Your menu, tables and history stay as they are.' },
  { q: 'What if I need more tables than my plan allows?', a: 'Move up a plan, or talk to us about a custom plan for several outlets.' },
];

export default function Pricing() {
  const plans = usePlans();
  const [cycle, setCycle] = useState<BillingCycle>('MONTHLY');
  return (
    <div className="relative isolate">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-[radial-gradient(55%_60%_at_50%_0%,var(--brand-glow),transparent)] opacity-70" />
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-2xl animate-up text-center">
          <p className="text-sm font-semibold text-brand">Pricing</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
            Simple plans that <Accent>grow</Accent> with you
          </h1>
          <p className="mt-4 text-lg text-soft">One flat price per restaurant. No commission on orders, and no card needed to start.</p>
          <div className="mt-8 flex justify-center">
            <CycleSwitch cycle={cycle} onChange={setCycle} plans={plans.data} />
          </div>
        </div>
        <div className="mt-12">
          <Loaded query={plans} skeleton={<div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[32rem] rounded-3xl" />)}</div>}>
            {(all) => {
              const list = all.filter((p) => p.is_active);
              return (
                <>
                  <PlanGrid
                    plans={list}
                    render={(p, prev) => (
                      <PlanCard
                        plan={p}
                        prev={prev}
                        cycle={cycle}
                        featured={Boolean(p.badge)}
                        action={
                          <Link to="/register" className={buttonClass(p.badge ? 'primary' : 'secondary', 'lg', 'w-full')}>
                            {p.is_free ? 'Start free' : p.trial_days ? `Try free for ${p.trial_days} days` : 'Get started'}
                          </Link>
                        }
                      />
                    )}
                  />
                  <div className="mt-6 flex flex-wrap items-center gap-5 rounded-3xl border bg-linear-to-r from-sunken/80 to-surface p-6 shadow-xs">
                    <span className="grid size-12 place-items-center rounded-2xl bg-ink text-surface"><Building2 className="size-6" /></span>
                    <div className="min-w-60 flex-1">
                      <h2 className="font-semibold">Several outlets or a hotel?</h2>
                      <p className="text-sm text-soft">We will set up a custom plan with the limits, features and price that fit how you work.</p>
                    </div>
                    <Link to="/contact" className={buttonClass('secondary')}>Talk to us <ArrowRight /></Link>
                  </div>
                  <p className="mt-6 flex items-center justify-center gap-2 text-center text-sm text-soft"><ShieldCheck className="size-4 shrink-0 text-good" /> No commission, no setup fee. Change or cancel your plan at any time.</p>
                  <section className="mt-24">
                    <SectionHead center eyebrow="Side by side" title="Compare every feature" className="mb-8" />
                    <PlanCompare plans={list} />
                  </section>
                </>
              );
            }}
          </Loaded>
        </div>
        <section className="mx-auto mt-24 max-w-3xl">
          <SectionHead center eyebrow="Good to know" title="Questions" />
          <Faq items={QUESTIONS} />
        </section>
      </div>
    </div>
  );
}
