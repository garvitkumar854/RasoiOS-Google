import { Check, ChefHat, LayoutGrid, Minus, Users } from 'lucide-react';
import { Fragment, ReactNode } from 'react';
import { ALWAYS_INCLUDED, FEATURES } from '../../shared/plans';
import type { BillingCycle, Plan } from '../../shared/types';
import { cn, inr } from '../lib/format';
import { limitText } from '../lib/plans';
import { Segmented } from './ui';

/** The biggest yearly saving across plans, as a whole percentage. */
export function yearlySaving(plans: Plan[]) {
  return Math.max(0, ...plans.filter((p) => !p.is_free && p.monthly_price > 0).map((p) => Math.round((1 - p.yearly_price / (p.monthly_price * 12)) * 100)));
}

export function CycleSwitch({ cycle, onChange, plans }: { cycle: BillingCycle; onChange: (c: BillingCycle) => void; plans?: Plan[] }) {
  const save = plans ? yearlySaving(plans) : 0;
  return (
    <div className="flex items-center gap-3">
      <Segmented label="Billing period" value={cycle} onChange={onChange} options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly' }]} />
      {save > 0 && <span className="rounded-full bg-good-tint px-2.5 py-1 text-xs font-semibold text-good">Save up to {save}%</span>}
    </div>
  );
}

const LIMITS = [
  { key: 'max_tables', word: 'tables', icon: LayoutGrid },
  { key: 'max_staff', word: 'staff accounts', icon: Users },
  { key: 'max_menu_items', word: 'dishes on the menu', icon: ChefHat },
] as const;

/**
 * One plan, written the way big subscription products do it: price, limits,
 * then only what this plan adds over the one before it.
 */
export function PlanCard({ plan: p, prev, cycle, featured, current, action, className }: { plan: Plan; prev?: Plan; cycle: BillingCycle; featured?: boolean; current?: boolean; action: ReactNode; className?: string }) {
  const yearly = cycle === 'YEARLY';
  const price = yearly ? p.yearly_price : p.monthly_price;
  const saved = p.monthly_price * 12 - p.yearly_price;
  const added = FEATURES.filter((f) => p.features.includes(f.code) && !prev?.features.includes(f.code));
  return (
    <article
      className={cn(
        'relative flex flex-col rounded-3xl border bg-surface p-6 shadow-xs transition-shadow hover:shadow-md',
        featured && 'border-transparent bg-linear-to-b from-brand-tint/70 to-surface shadow-lg ring-2 ring-brand',
        current && !featured && 'border-brand/50',
        className
      )}
    >
      {(p.badge || current) && (
        <span className={cn('absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-semibold shadow-sm', current ? 'bg-ink text-surface' : 'bg-brand text-on-brand')}>{current ? 'Your plan' : p.badge}</span>
      )}
      <h3 className="text-lg font-bold">{p.name}</h3>
      <p className="mt-1 min-h-10 text-sm text-soft">{p.tagline}</p>
      <p className="mt-5 flex items-baseline gap-1">
        <span key={`${price}`} className="animate-in font-display text-4xl font-bold tracking-tight tabular-nums">{p.is_free ? '₹0' : inr(yearly ? Math.round(price / 12) : price)}</span>
        <span className="text-sm text-soft">{p.is_free ? 'forever' : '/ month'}</span>
      </p>
      <p className="mt-1 min-h-5 text-xs text-soft">
        {p.is_free ? 'No card, no end date' : yearly ? <>{inr(price)} billed yearly{saved > 0 && <b className="ml-1 font-semibold text-good">· save {inr(saved)}</b>}</> : 'Billed monthly'}
      </p>
      <div className="mt-6">{action}</div>
      <ul className="mt-6 space-y-2.5 border-t pt-5 text-sm">
        {LIMITS.map(({ key, word, icon: Icon }) => (
          <li key={key} className="flex items-center gap-2.5">
            <Icon className="size-4 shrink-0 text-soft" />
            <span><b className="font-semibold">{p[key] ? `Up to ${p[key]}` : 'Unlimited'}</b> {word}</span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-xs font-semibold tracking-wide text-soft uppercase">{prev ? `Everything in ${prev.name}, plus` : 'Includes'}</p>
      <ul className="mt-3 flex-1 space-y-2.5 text-sm">
        {(prev ? [] : ALWAYS_INCLUDED.slice(0, 2)).map((x) => (
          <li key={x} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-good" /> {x}</li>
        ))}
        {added.map((f) => (
          <li key={f.code} className="flex gap-2.5" title={f.detail}><Check className="mt-0.5 size-4 shrink-0 text-good" /> {f.name}</li>
        ))}
        {prev && !added.length && <li className="text-soft">More room for a bigger team and menu</li>}
      </ul>
    </article>
  );
}

/** Plan cards in a grid, each one telling what it adds to the one before. */
export function PlanGrid({ plans, render }: { plans: Plan[]; render: (p: Plan, prev: Plan | undefined, i: number) => ReactNode }) {
  return <div className={cn('grid gap-5 pt-3 sm:grid-cols-2', plans.length >= 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3')}>{plans.map((p, i) => <Fragment key={p.id}>{render(p, plans[i - 1], i)}</Fragment>)}</div>;
}

const Yes = () => <Check className="mx-auto size-4.5 text-good" aria-label="Included" />;
const No = () => <Minus className="mx-auto size-4 text-line-strong" aria-label="Not included" />;

/** Every plan side by side, row by row. */
export function PlanCompare({ plans, current }: { plans: Plan[]; current?: string }) {
  const head = (text: string) => (
    <tr>
      <th colSpan={plans.length + 1} className="bg-sunken/50 px-4 py-2.5 text-left text-xs font-semibold tracking-wide text-soft uppercase">{text}</th>
    </tr>
  );
  return (
    <div className="overflow-x-auto rounded-2xl border bg-surface shadow-xs">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-b">
            <th className="w-1/3 px-4 py-4 text-left font-semibold">Compare plans</th>
            {plans.map((p) => (
              <th key={p.id} className={cn('px-3 py-4 text-center font-semibold', p.id === current && 'text-brand')}>
                {p.name}
                {p.id === current && <span className="block text-[11px] font-medium">Your plan</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:px-3 [&_td]:py-3 [&_tr]:border-b [&_tr:last-child]:border-0">
          {head('Limits')}
          {LIMITS.map(({ key, word }) => (
            <tr key={key}>
              <td className="px-4! first-letter:uppercase">{word}</td>
              {plans.map((p) => <td key={p.id} className="text-center font-medium tabular-nums">{limitText(p[key])}</td>)}
            </tr>
          ))}
          {head('Features')}
          {FEATURES.map((f) => (
            <tr key={f.code}>
              <td className="px-4!">
                <span className="font-medium">{f.name}</span>
                <span className="block text-xs text-soft">{f.detail}</span>
              </td>
              {plans.map((p) => <td key={p.id}>{p.features.includes(f.code) ? <Yes /> : <No />}</td>)}
            </tr>
          ))}
          {head('In every plan')}
          {ALWAYS_INCLUDED.map((x) => (
            <tr key={x}>
              <td className="px-4!">{x}</td>
              {plans.map((p) => <td key={p.id}><Yes /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
