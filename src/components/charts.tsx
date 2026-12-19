import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { CSSProperties, PointerEvent, ReactNode, useEffect, useId, useRef, useState } from 'react';
import { cn } from '../lib/format';

/** Small SVG charts. A chart library would add more download than the rest of the app's screens together. */

interface Point {
  label: string;
  value: number;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A round number at or above the largest value, so the axis reads 0, 5K, 10K. */
function niceMax(max: number): number {
  if (max <= 4) return 4;
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 8, 10].map((m) => m * unit).find((v) => v >= max)!;
}

const H = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 48 };

export function TimeChart({ points, format, axis, type = 'line', name }: { points: Point[]; format: (n: number) => string; axis: (n: number) => string; type?: 'line' | 'bar'; name: string }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const fade = useId();
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const w = Math.max(50, width - PAD.left - PAD.right);
  const h = H - PAD.top - PAD.bottom;
  const band = w / Math.max(1, points.length);
  const x = (i: number) => PAD.left + band * (i + 0.5);
  const y = (v: number) => PAD.top + h - (v / max) * h;
  const every = Math.ceil(points.length / Math.max(2, Math.floor(w / 64)));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('');
  const thick = Math.min(24, Math.max(2, band - 2));

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left;
    setHover(Math.max(0, Math.min(points.length - 1, Math.floor(px / band))));
  };
  const at = hover === null ? null : points[hover];

  return (
    <div ref={ref} className="relative">
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`${name}. Highest ${format(Math.max(0, ...points.map((p) => p.value)))}.`}
        tabIndex={0}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setHover((i) => Math.min(points.length - 1, (i ?? -1) + 1));
          if (e.key === 'ArrowLeft') setHover((i) => Math.max(0, (i ?? points.length) - 1));
        }}
        className="block touch-pan-y"
      >
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(max * t)} y2={y(max * t)} stroke="var(--line)" />
            <text x={PAD.left - 8} y={y(max * t) + 4} textAnchor="end" className="fill-soft text-[11px] tabular-nums">
              {axis(max * t)}
            </text>
          </g>
        ))}
        {points.map((p, i) => i % every === 0 && (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="fill-soft text-[11px]">
            {p.label}
          </text>
        ))}
        {type === 'line' ? (
          <>
            <defs>
              <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--chart-1)" stopOpacity={0.22} />
                <stop offset="1" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <path d={`${line}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${fade})`} className="animate-in" />
            <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="[stroke-dasharray:1] [animation:draw_900ms_var(--ease-fluid)_both]" />
            {at && hover !== null && (
              <>
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={y(0)} stroke="var(--soft)" opacity={0.5} />
                <circle cx={x(hover)} cy={y(at.value)} r={5} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
              </>
            )}
          </>
        ) : (
          points.map((p, i) => {
            const top = y(p.value);
            const r = Math.min(4, thick / 2, y(0) - top);
            const left = x(i) - thick / 2;
            return (
              p.value > 0 && (
                <path
                  key={i}
                  d={`M${left},${y(0)}V${top + r}Q${left},${top} ${left + r},${top}H${left + thick - r}Q${left + thick},${top} ${left + thick},${top + r}V${y(0)}Z`}
                  fill="var(--chart-1)"
                  opacity={hover === null || hover === i ? 1 : 0.45}
                  className="origin-bottom [transform-box:fill-box] [animation:grow_600ms_var(--ease-fluid)_both] transition-opacity"
                  style={{ animationDelay: `${Math.min(i, 24) * 18}ms` }}
                />
              )
            );
          })
        )}
      </svg>
      {at && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 rounded-lg border bg-surface px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
          style={{ left: Math.min(Math.max(x(hover), 60), width - 60), transform: 'translateX(-50%)' }}
        >
          <div className="text-soft">{at.label}</div>
          <div className="text-sm font-semibold">{format(at.value)}</div>
        </div>
      )}
    </div>
  );
}

/** One whole split into parts, with every amount written out. */
export function SplitBar({ parts, format }: { parts: { label: string; value: number; color: string }[]; format: (n: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return <p className="text-sm text-soft">No payments in this period.</p>;
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {parts.map((p) => p.value > 0 && <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
      </div>
      <dl className="mt-4 space-y-2.5">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center gap-2.5 text-sm">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} />
            <dt>{p.label}</dt>
            <dd className="ml-auto font-medium tabular-nums">{format(p.value)}</dd>
            <dd className="w-10 text-right text-soft tabular-nums">{Math.round((p.value / total) * 100)}%</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function RankedBars({ rows, format }: { rows: { label: string; value: number; note: string }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="mb-1 flex justify-between gap-3">
            <span className="truncate">{r.label}</span>
            <span className="shrink-0 tabular-nums">
              <b className="font-medium">{format(r.value)}</b> <span className="text-soft">{r.note}</span>
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-sunken">
            <div className="h-full origin-left rounded-full [animation:grow-x_700ms_var(--ease-fluid)_both]" style={{ width: `${(r.value / max) * 100}%`, background: 'var(--chart-1)' }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A key number with an icon, a note and, optionally, a small trend line under it. */
export function Stat({ label, value, note, tone, icon, trend, className, style }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'good' | 'bad' | 'warn'; icon?: ReactNode; trend?: number[]; className?: string; style?: CSSProperties }) {
  return (
    <div style={style} className={cn('relative overflow-hidden rounded-2xl border bg-surface p-4 shadow-xs', className)}>
      <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-soft">
        {label}
        {icon && <span className="grid size-8 place-items-center rounded-lg bg-sunken text-ink/70 [&_svg]:size-4">{icon}</span>}
      </div>
      <div className="mt-2 font-display text-[26px] leading-8 font-bold tracking-tight tabular-nums">{value}</div>
      {note && <div className={cn('mt-1 flex items-center gap-1 text-xs', tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : 'text-soft')}>{note}</div>}
      {trend && trend.some((v) => v > 0) && <Sparkline values={trend} />}
    </div>
  );
}

/** A tiny trend line with no axis. The numbers are always written beside it. */
export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${30 - (v / max) * 26}`).join(' ');
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="mt-3 h-8 w-full [animation:reveal_900ms_var(--ease-fluid)_both]" aria-hidden>
      <polyline points={pts} fill="none" stroke="var(--chart-1)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** An arrow and the change in words, for a stat note. */
export const Delta = ({ text, tone }: { text: string; tone?: 'good' | 'bad' }) => (
  <>
    {tone === 'good' ? <ArrowUpRight className="size-3.5" /> : tone === 'bad' ? <ArrowDownRight className="size-3.5" /> : null}
    {text}
  </>
);

/** "12% more than yesterday", or nothing when there is nothing to compare with. */
export function change(now: number, before: number, than: string): { text: string; tone?: 'good' | 'bad' } {
  if (!before) return { text: `No sales ${than}` };
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return { text: `Same as ${than}` };
  return { text: `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than ${than}`, tone: pct > 0 ? 'good' : 'bad' };
}
