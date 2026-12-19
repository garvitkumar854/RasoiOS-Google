import { Plus } from 'lucide-react';
import { ReactNode } from 'react';
import { cn } from '../../lib/format';

/** Small pieces shared by the public pages. */

export function SectionHead({ eyebrow, title, children, center, className }: { eyebrow?: string; title: ReactNode; children?: ReactNode; center?: boolean; className?: string }) {
  return (
    <div className={cn('max-w-2xl', center && 'mx-auto text-center', className)}>
      {eyebrow && <p className="text-sm font-semibold text-brand">{eyebrow}</p>}
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-4xl">{title}</h2>
      {children && <p className="mt-4 text-lg text-pretty text-soft">{children}</p>}
    </div>
  );
}

/** An accent word in the serif face, for headlines. */
export const Accent = ({ children }: { children: ReactNode }) => <span className="font-serif font-normal tracking-normal italic">{children}</span>;

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="mt-8 space-y-3">
      {items.map((x) => (
        <details key={x.q} className="group rounded-2xl border bg-surface px-5 shadow-xs transition-shadow open:shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
            {x.q}
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken transition-transform duration-300 group-open:rotate-45"><Plus className="size-4" /></span>
          </summary>
          <p className="-mt-1 pb-5 text-soft">{x.a}</p>
        </details>
      ))}
    </div>
  );
}
