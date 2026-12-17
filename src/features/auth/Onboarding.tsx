import { Check } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BillingCycle } from '../../../shared/types';
import { Badge, Button, Input, Loaded, Segmented } from '../../components/ui';
import { useAction, usePlans } from '../../lib/data';
import { cn, inr } from '../../lib/format';
import { useSession } from '../../lib/session';
import { planLimits } from '../../lib/plans';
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
          const chosen = list.find((p) => p.id === planId) ?? list.find((p) => p.code === 'STARTER') ?? list[0];
          return (
            <div className="space-y-5">
              <Segmented label="Billing period" value={cycle} onChange={setCycle} options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly' }]} />
              <div role="radiogroup" aria-label="Plan" className="grid gap-3 sm:grid-cols-2">
                {list.map((p) => (
                  <label key={p.id} className={cn('cursor-pointer rounded-xl border p-4', chosen.id === p.id && 'border-brand bg-brand-tint/50 ring-1 ring-brand')}>
                    <input type="radio" name="plan" className="sr-only" checked={chosen.id === p.id} onChange={() => setPlanId(p.id)} />
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{p.name}</span>
                      {!p.is_free && me?.trial_available && p.trial_days > 0 && <Badge tone="good">{p.trial_days} days free</Badge>}
                    </span>
                    <span className="mt-1 block text-sm">
                      {p.is_free ? 'Free' : `${inr(cycle === 'YEARLY' ? p.yearly_price : p.monthly_price)} / ${cycle === 'YEARLY' ? 'year' : 'month'}`}
                    </span>
                    <span className="mt-3 block space-y-1 text-sm text-soft">
                      {planLimits(p).map((l) => (
                        <span key={l} className="flex items-center gap-2"><Check className="size-3.5 shrink-0" /> {l}</span>
                      ))}
                    </span>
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
