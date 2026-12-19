import { Check, LayoutGrid, Users } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BillingCycle } from '../../../shared/types';
import { CycleSwitch } from '../../components/Plans';
import { Badge, Button, Input, Loaded } from '../../components/ui';
import { FEATURES } from '../../../shared/plans';
import { useAction, usePlans } from '../../lib/data';
import { cn, inr } from '../../lib/format';
import { useSession } from '../../lib/session';
import { limitText } from '../../lib/plans';
import { rpc } from '../../lib/supabase';
import { AuthLayout } from './AuthLayout';

export default function Onboarding() {
  const { me, refresh, switchTo, signOut } = useSession();
  const navigate = useNavigate();
  const plans = usePlans();
  const [details, setDetails] = useState<Record<string, string> | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>('MONTHLY');
  const [planId, setPlanId] = useState('');
  const create = useAction((plan_id: string) => rpc<string>('onboard_restaurant', { p: { ...details, plan_id, billing_cycle: cycle } }));

  async function finish(id: string) {
    const rid = await create.mutateAsync(id).catch(() => null);
    if (!rid) return;
    switchTo(rid);
    await refresh();
    void navigate('/app', { replace: true });
  }

  if (!details)
    return (
      <AuthLayout wide title="Set up your restaurant" hint="Step 1 of 2. You can change all of this later in Settings." footer={<button className="underline" onClick={() => void signOut()}>Sign out</button>}>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            setDetails(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
          }}
        >
          <Input wrapClass="sm:col-span-2" label="Restaurant name" name="name" minLength={2} maxLength={120} required autoFocus hint="Guests see this name on the QR menu and on receipts." />
          <Input label="Restaurant phone" name="phone" type="tel" defaultValue={me?.profile.phone} />
          <Input label="GSTIN (optional)" name="gstin" maxLength={15} className="uppercase" hint="Adding it turns on GST at 5%." />
          <Input wrapClass="sm:col-span-2" label="Address" name="address" autoComplete="street-address" />
          <Input label="City" name="city" required />
          <div className="grid grid-cols-2 gap-4">
            <Input label="State" name="state" />
            <Input label="PIN code" name="postal_code" inputMode="numeric" maxLength={6} />
          </div>
          <Button type="submit" size="lg" className="sm:col-span-2">Continue</Button>
        </form>
      </AuthLayout>
    );

  return (
    <AuthLayout wide title="Choose a plan" hint={`Step 2 of 2. ${me?.trial_available ? 'Paid plans start with a free trial. No payment details needed.' : 'Your free trial has been used, so paid plans start once we confirm your payment.'}`}>
      <Loaded query={plans}>
        {(list) => {
          const shown = list.filter((p) => p.is_active);
          const chosen = shown.find((p) => p.id === planId) ?? shown.find((p) => p.badge) ?? shown.find((p) => p.code === 'STARTER') ?? shown[0];
          return (
            <div className="space-y-5">
              <CycleSwitch cycle={cycle} onChange={setCycle} plans={shown} />
              <div role="radiogroup" aria-label="Plan" className="grid gap-3 sm:grid-cols-2">
                {shown.map((p) => (
                  <label key={p.id} className={cn('relative cursor-pointer rounded-2xl border bg-surface p-4 transition-all hover:border-line-strong has-focus-visible:ring-2 has-focus-visible:ring-brand/40', chosen.id === p.id && 'border-brand bg-brand-tint/40 ring-2 ring-brand/20 hover:border-brand')}>
                    <input type="radio" name="plan" className="sr-only" checked={chosen.id === p.id} onChange={() => setPlanId(p.id)} />
                    <span className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold">
                        <span className={cn('grid size-4.5 place-items-center rounded-full border-2 transition-colors', chosen.id === p.id ? 'border-brand bg-brand' : 'border-line-strong')}>{chosen.id === p.id && <Check className="size-3 text-on-brand" strokeWidth={3} />}</span>
                        {p.name}
                      </span>
                      {p.badge ? <Badge tone="brand">{p.badge}</Badge> : !p.is_free && me?.trial_available && p.trial_days > 0 && <Badge tone="good">{p.trial_days} days free</Badge>}
                    </span>
                    <span className="mt-2 block font-display text-xl font-bold tabular-nums">
                      {p.is_free ? '₹0' : inr(cycle === 'YEARLY' ? p.yearly_price : p.monthly_price)}
                      <span className="text-sm font-normal text-soft">{p.is_free ? ' forever' : cycle === 'YEARLY' ? ' / year' : ' / month'}</span>
                    </span>
                    <span className="mt-3 flex gap-4 text-xs text-soft">
                      <span className="flex items-center gap-1.5"><LayoutGrid className="size-3.5" /> {limitText(p.max_tables)} tables</span>
                      <span className="flex items-center gap-1.5"><Users className="size-3.5" /> {limitText(p.max_staff)} staff</span>
                    </span>
                    <span className="mt-2 block text-xs text-soft">{FEATURES.filter((f) => p.features.includes(f.code)).map((f) => f.name).join(' · ')}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-between gap-2">
                <Button variant="ghost" onClick={() => setDetails(null)}>Back</Button>
                <Button size="lg" loading={create.isPending} onClick={() => void finish(chosen.id)}>
                  {chosen.is_free ? 'Start on the free plan' : me?.trial_available && chosen.trial_days > 0 ? `Start ${chosen.trial_days}-day trial` : 'Request this plan'}
                </Button>
              </div>
            </div>
          );
        }}
      </Loaded>
    </AuthLayout>
  );
}
