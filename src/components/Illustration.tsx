import { cn } from '../lib/format';

/**
 * Small line drawings for empty screens. They use the theme colours, so they suit light,
 * dark and each restaurant's own colour, and add under 1 KB each.
 */
const ART = {
  plate: (
    <>
      <ellipse cx="60" cy="70" rx="38" ry="9" className="fill-sunken" />
      <path d="M26 64h68" />
      <path d="M32 64a28 28 0 0 1 56 0" className="fill-surface" />
      <circle cx="60" cy="33" r="3.5" className="fill-brand stroke-brand" />
      <path d="M44 50c3-6 8-9 14-10" className="stroke-brand" />
    </>
  ),
  menu: (
    <>
      <rect x="34" y="16" width="52" height="66" rx="6" className="fill-surface" />
      <path d="M44 30h32M44 42h22M44 52h28M44 62h18" />
      <circle cx="80" cy="42" r="2" className="fill-brand stroke-brand" />
      <circle cx="80" cy="62" r="2" className="fill-brand stroke-brand" />
      <path d="M86 24l8-6M88 34h9" className="stroke-brand" />
    </>
  ),
  table: (
    <>
      <path d="M22 52h76M32 52v26M88 52v26" />
      <rect x="50" y="22" width="20" height="24" rx="3" className="fill-surface" />
      <path d="M55 28h4v4h-4zM61 36h4v4h-4zM55 36h2M63 28h2" className="stroke-brand" />
      <path d="M46 52l4-6h20l4 6" />
    </>
  ),
  bell: (
    <>
      <path d="M30 70h60" />
      <path d="M36 66a24 24 0 0 1 48 0z" className="fill-surface" />
      <path d="M60 36v6" />
      <circle cx="60" cy="33" r="3" className="fill-brand stroke-brand" />
      <path d="M24 34l-6-4M96 34l6-4M20 48h-7M100 48h7" className="stroke-brand" />
    </>
  ),
  receipt: (
    <>
      <path d="M40 14h40v68l-6-4-7 4-7-4-7 4-7-4-6 4z" className="fill-surface" />
      <path d="M48 28h24M48 38h16M48 48h20" />
      <path d="M48 62h24" className="stroke-brand" />
    </>
  ),
  search: (
    <>
      <circle cx="54" cy="44" r="20" className="fill-surface" />
      <path d="M69 59l14 14" strokeWidth="4" />
      <path d="M46 40c1-4 4-7 8-8" className="stroke-brand" />
    </>
  ),
  chart: (
    <>
      <path d="M26 78h70M30 78V22" />
      <path d="M38 66l14-12 12 6 20-22" className="stroke-brand" strokeWidth="3" />
      <circle cx="84" cy="38" r="3.5" className="fill-brand stroke-brand" />
    </>
  ),
};

export type ArtName = keyof typeof ART;

export function Illustration({ name, className }: { name: ArtName; className?: string }) {
  return (
    <svg viewBox="0 0 120 96" className={cn('mb-3 h-24 w-30 text-line-strong', className)} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="60" cy="48" r="44" className="fill-brand-tint stroke-none" opacity="0.7" />
      {ART[name]}
    </svg>
  );
}
