import { useId } from 'react';
import { cn } from '../lib/format';

/** A cooking pot with steam, on a terracotta tile. Same drawing as public/favicon.svg. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8 shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E2601F" />
          <stop offset="1" stopColor="#9A3412" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <rect x=".5" y=".5" width="31" height="31" rx="8.5" fill="none" stroke="#fff" strokeOpacity=".18" />
      <path d="M7 14.5h18a9 9 0 0 1-18 0Z" fill="#fff" />
      <path d="M5.5 14.5h21" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12.5 10.5c0-1.8 1.8-1.8 1.8-3.6M17.7 10.5c0-1.8 1.8-1.8 1.8-3.6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity=".9" />
    </svg>
  );
}

export const Logo = ({ className, markOnly }: { className?: string; markOnly?: boolean }) => (
  <span className={cn('inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight', className)}>
    <LogoMark />
    {markOnly ? <span className="sr-only">RasoiOS</span> : <span>Rasoi<span className="text-brand">OS</span></span>}
  </span>
);
