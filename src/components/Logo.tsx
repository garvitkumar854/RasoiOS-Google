import { cn } from '../lib/format';

export const Logo = ({ className, markOnly }: { className?: string; markOnly?: boolean }) => (
  <span className={cn('inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight', className)}>
    <img src="/favicon.svg" alt={markOnly ? 'RasoiOS' : ''} className="size-8" />
    {!markOnly && 'RasoiOS'}
  </span>
);
