import { Lock, Sparkles } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router';
import { Feature, FEATURES } from '../../shared/plans';
import { usePlans } from '../lib/data';
import { useWorkspace } from '../lib/session';
import { Badge, buttonClass, Empty } from './ui';

/** "Starter and above": the cheapest offered plan that includes a feature. */
export function useCheapestWith(feature: Feature) {
  const plans = usePlans();
  return plans.data?.filter((p) => p.is_active && p.features.includes(feature)).sort((a, b) => a.monthly_price - b.monthly_price)[0]?.name;
}

/** Shown in place of a screen the plan does not include. */
export function Upgrade({ feature, children, extra }: { feature: Feature; children?: ReactNode; extra?: ReactNode }) {
  const { can } = useWorkspace();
  const info = FEATURES.find((f) => f.code === feature)!;
  const plan = useCheapestWith(feature);
  return (
    <Empty
      icon={<Sparkles />}
      title={`${info.name} ${plan ? `comes with ${plan} and above` : 'is part of a higher plan'}`}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {extra}
          {can('subscription:manage') ? <Link to="/app/subscription" className={buttonClass()}>Compare plans</Link> : <p className="text-sm text-soft">Ask the owner to upgrade.</p>}
        </div>
      }
    >
      {children ?? info.detail}.
    </Empty>
  );
}

/** A small lock label for an option the plan does not include. */
export const PlanLock = ({ feature }: { feature: Feature }) => {
  const plan = useCheapestWith(feature);
  return <Badge tone="brand"><Lock /> {plan ?? 'Upgrade'}</Badge>;
};
