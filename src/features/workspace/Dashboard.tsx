import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BellRing, Check, ChefHat, Clock, IndianRupee, ReceiptText, ShoppingBag, Sparkles, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Dashboard as Data, Report } from '../../../shared/types';
import { change, Delta, RankedBars, SplitBar, Stat, TimeChart } from '../../components/charts';
import { Illustration } from '../../components/Illustration';
import { OrderBadge } from '../../components/order';
import { PlanLock } from '../../components/Upgrade';
import { buttonClass, Empty, Loaded, PageHeader, Section, Segmented, seq, Skeleton } from '../../components/ui';
import { useTables } from '../../lib/data';
import { ago, cn, dayIn, formatDay, inr, inrShort, plural } from '../../lib/format';
import { useLive } from '../../lib/live';
import { useSession, useWorkspace } from '../../lib/session';
import { rpc } from '../../lib/supabase';
import { CallList } from './Calls';

const STEPS: Record<keyof Data['setup'], { label: string; to: string }> = {
  menu: { label: 'Add your menu', to: 'menu' },
  tables: { label: 'Add tables and print QR codes', to: 'tables' },
  upi: { label: 'Add your UPI ID', to: 'settings?tab=payments' },
  logo: { label: 'Upload your logo', to: 'settings' },
  staff: { label: 'Add your staff', to: 'staff' },
};

export const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

/** Hours from the first to the last one with orders, so a dinner-only place has no empty morning. */
export function hourPoints(hours: Report['hours']) {
  const used = Object.keys(hours).map(Number);
  if (!used.length) return [];
  const from = Math.min(...used);
  return Array.from({ length: Math.max(...used) - from + 1 }, (_, i) => ({ label: hourLabel(from + i), value: hours[from + i] ?? 0 }));
}

export const paymentParts = (t: { cash: number; upi: number; card: number }) => [
  { label: 'Cash', value: t.cash, color: 'var(--chart-1)' },
  { label: 'UPI', value: t.upi, color: 'var(--chart-2)' },
  { label: 'Card', value: t.card, color: 'var(--chart-3)' },
];

function greeting(timezone: string) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: timezone }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

type Range = '7' | '30' | '90';

export default function Dashboard() {
  const { rid, timezone, name, can, has } = useWorkspace();
  const { me } = useSession();
  const { calls } = useLive();
  const [range, setRange] = useState<Range>('7');
  const today = useQuery({ queryKey: ['dashboard', rid], refetchInterval: 2 * 60_000, refetchOnWindowFocus: true, queryFn: () => rpc<Data>('dashboard', { p_rid: rid }) });
  const trend = useQuery({
    queryKey: ['report', rid, range],
    placeholderData: (prev) => prev,
    staleTime: 5 * 60_000,
    queryFn: () => rpc<Report>('report_summary', { p_rid: rid, p_from: dayIn(timezone, 1 - Number(range)), p_to: dayIn(timezone) }),
  });
  const first = me?.profile.full_name.split(' ')[0];
  const week = trend.data && range === '7' ? trend.data.days : undefined;
  const ranges: { value: Range; label: string }[] = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }];

  return (
    <>
      <PageHeader
        eyebrow={new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone }).format(new Date())}
        title={`${greeting(timezone)}${first ? `, ${first}` : ''}`}
        hint={`Here is how ${name} is doing today.`}
      >
        {can('orders:create') && <Link to="/app/new-order" className={buttonClass()}><ShoppingBag /> Take order</Link>}
      </PageHeader>

      <div className="@container space-y-5">
        <Loaded query={today} skeleton={<div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>}>
          {(d) => {
            const day = change(d.today.revenue, d.yesterday_so_far, 'yesterday');
            const lastWeek = change(d.today.revenue, d.last_week_so_far, 'last week');
            const done = Object.values(d.setup).filter(Boolean).length;
            return (
              <>
                {done < 5 && can('settings:write') && <Setup d={d} done={done} />}
                <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
                  <Stat className="stagger" style={seq(0)} label="Sales today" icon={<IndianRupee />} value={inr(d.today.revenue)} tone={day.tone} note={<Delta {...day} />} trend={week?.map((x) => x.revenue)} />
                  <Stat className="stagger" style={seq(1)} label="Orders today" icon={<ReceiptText />} value={d.today.orders} note={`${d.open_orders} open now${d.today.cancelled ? `, ${d.today.cancelled} cancelled` : ''}`} trend={week?.map((x) => x.orders)} />
                  <Stat className="stagger" style={seq(2)} label="Average bill" icon={<Wallet />} value={d.today.bills ? inr(Math.round(d.today.revenue / d.today.bills)) : '–'} note={`${plural(d.today.bills, 'bill')} paid · ${lastWeek.text.toLowerCase()}`} />
                  <Link to="/app/billing" style={seq(3)} className="stagger lift rounded-2xl">
                    <Stat
                      className="h-full hover:border-brand/40"
                      label="Waiting for payment"
                      icon={<Clock />}
                      value={inr(d.unpaid_amount)}
                      tone={d.upi_to_verify ? 'warn' : undefined}
                      note={d.upi_to_verify ? `${d.upi_to_verify} UPI to check` : plural(d.unpaid_count, 'unpaid bill')}
                    />
                  </Link>
                </div>
                <div className="grid gap-5 @4xl:grid-cols-[1fr_22rem]">
                  {can('tables:read') ? <Floor busy={d.tables_busy} total={d.tables_total} /> : <OpenNow />}
                  <div className="space-y-5">
                    {can('tables:read') && has('waiter_call') && (
                      <Section title="Guests calling" icon={<BellRing />} hint={calls.length ? undefined : 'Calls from the QR menu show up here.'}>
                        {calls.length ? <CallList calls={calls} compact /> : <p className="text-sm text-soft">Nobody is calling right now.</p>}
                      </Section>
                    )}
                    <Section title="Right now">
                      <dl className="space-y-3 text-sm">
                        <div className="flex justify-between"><dt className="text-soft">Open orders</dt><dd className="font-medium tabular-nums">{d.open_orders}</dd></div>
                        <div className="flex justify-between"><dt className="text-soft">Items sold out</dt><dd className="font-medium tabular-nums">{d.sold_out ? <Link to="/app/menu" className="text-warn hover:underline">{d.sold_out}</Link> : 0}</dd></div>
                        <div className="flex justify-between"><dt className="text-soft">Discounts given today</dt><dd className="font-medium tabular-nums">{inr(d.today.discount)}</dd></div>
                        <div className="flex justify-between"><dt className="text-soft">Compared with last week</dt><dd className={cn('flex items-center gap-1 font-medium', lastWeek.tone === 'good' ? 'text-good' : lastWeek.tone === 'bad' ? 'text-bad' : 'text-soft')}><Delta {...lastWeek} /></dd></div>
                      </dl>
                    </Section>
                  </div>
                </div>
                {can('tables:read') && <OpenNow />}
              </>
            );
          }}
        </Loaded>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
          <h2 className="text-xl font-semibold">How it is going</h2>
          <div className="flex items-center gap-2">
            {!has('reports') && <PlanLock feature="reports" />}
            <Segmented label="Period" value={range} onChange={setRange} options={has('reports') ? ranges : ranges.slice(0, 1)} />
          </div>
        </div>
        <Loaded query={trend} skeleton={<Skeleton className="h-72 rounded-2xl" />}>
          {(r) =>
            r.totals.orders ? (
              <div className="grid gap-5 @4xl:grid-cols-3">
                <Section title="Sales" hint={`${inr(r.totals.revenue)} in total. ${change(r.totals.revenue, r.previous.revenue, `the ${range} days before`).text}.`} className="@4xl:col-span-2">
                  <TimeChart name="Sales by day" points={r.days.map((d) => ({ label: formatDay(d.day), value: d.revenue }))} format={inr} axis={inrShort} />
                </Section>
                <Section title="How guests paid"><SplitBar parts={paymentParts(r.totals)} format={inr} /></Section>
                <Section title="Busy hours" hint="Orders by hour" className="@4xl:col-span-2">
                  <TimeChart type="bar" name="Orders by hour" points={hourPoints(r.hours)} format={(n) => plural(n, 'order')} axis={(n) => String(Math.round(n))} />
                </Section>
                <Section title="Best sellers">
                  <RankedBars rows={r.top_items.slice(0, 6).map((i) => ({ label: i.name, value: i.quantity, note: inrShort(i.revenue) }))} format={(n) => `${n} sold`} />
                </Section>
              </div>
            ) : (
              <Empty art={<Illustration name="chart" />} title="No orders in this period yet">Charts appear here after your first orders.</Empty>
            )
          }
        </Loaded>
      </div>
    </>
  );
}

function Setup({ d, done }: { d: Data; done: number }) {
  return (
    <section className="relative animate-up overflow-hidden rounded-2xl border bg-linear-to-br from-brand-tint/70 via-surface to-surface p-5 shadow-xs">
      <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-brand/10 blur-3xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-brand"><Sparkles className="size-4" /> Getting started</p>
          <h2 className="mt-1 text-lg font-semibold">Finish setting up your restaurant</h2>
          <p className="text-sm text-soft">{done} of 5 done. Guests can order once the menu and tables are in.</p>
        </div>
        <div className="flex h-2 w-40 overflow-hidden rounded-full bg-surface shadow-inner" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={5} aria-label="Setup progress">
          <div className="bg-brand transition-[width] duration-700" style={{ width: `${done * 20}%` }} />
        </div>
      </div>
      <ul className="relative mt-4 grid gap-2 @xl:grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-5">
        {(Object.keys(STEPS) as (keyof Data['setup'])[]).map((k) => (
          <li key={k}>
            {d.setup[k] ? (
              <span className="flex h-full items-center gap-2.5 rounded-xl border border-transparent bg-surface/60 px-3 py-2.5 text-sm text-soft line-through decoration-soft/40">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-good text-white"><Check className="size-3" /></span> {STEPS[k].label}
              </span>
            ) : (
              <Link to={`/app/${STEPS[k].to}`} className="group lift flex h-full items-center gap-2.5 rounded-xl border bg-surface px-3 py-2.5 text-sm font-medium shadow-xs hover:border-brand/40">
                <span className="size-5 shrink-0 rounded-full border-2 border-dashed border-line-strong" /> <span className="flex-1">{STEPS[k].label}</span> <ArrowRight className="size-3.5 text-soft transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every table at a glance: free, eating, food ready, or calling. */
function Floor({ busy, total }: { busy: number; total: number }) {
  const tables = useTables();
  const { orders, calls } = useLive();
  const list = tables.data ?? [];
  return (
    <Section
      title="Your floor"
      hint={total ? `${busy} of ${total} tables in use` : undefined}
      action={<Link to="/app/tables" className="text-sm font-medium text-brand hover:underline">Tables</Link>}
    >
      {list.length ? (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-2">
            {list.map((t) => {
              const here = orders?.filter((o) => o.table_id === t.id) ?? [];
              const calling = calls.some((c) => c.table_id === t.id && c.status === 'OPEN');
              const ready = here.some((o) => o.status === 'READY');
              const cooking = here.some((o) => ['ACCEPTED', 'PREPARING'].includes(o.status));
              const state = calling ? 'Calling' : ready ? 'Food ready' : cooking ? 'Cooking' : here.length ? 'Seated' : 'Free';
              return (
                <li key={t.id}>
                  <Link
                    to="/app/tables"
                    title={`Table ${t.number}: ${state}`}
                    className={cn(
                      'relative flex aspect-square flex-col items-center justify-center rounded-xl border text-sm font-semibold transition-colors',
                      state === 'Free' && 'border-dashed text-soft hover:border-line-strong',
                      state === 'Seated' && 'border-brand/25 bg-brand-tint/60 text-brand',
                      state === 'Cooking' && 'border-warn/30 bg-warn-tint text-warn',
                      state === 'Food ready' && 'border-good/30 bg-good-tint text-good',
                      state === 'Calling' && 'animate-ring border-warn bg-warn-tint text-warn'
                    )}
                  >
                    {t.number}
                    {state !== 'Free' && <span className="text-[10px] font-medium opacity-80">{state === 'Cooking' ? <ChefHat className="size-3" /> : state}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
            {[['Free', 'border border-dashed'], ['Seated', 'bg-brand-tint border border-brand/25'], ['Cooking', 'bg-warn-tint border border-warn/30'], ['Food ready', 'bg-good-tint border border-good/30']].map(([l, c]) => (
              <span key={l} className="flex items-center gap-1.5"><span className={cn('size-3 rounded', c)} /> {l}</span>
            ))}
          </p>
        </>
      ) : (
        <Empty className="py-6" art={<Illustration name="table" />} title="No tables yet" action={<Link to="/app/tables" className={buttonClass('secondary', 'sm')}>Add tables</Link>}>Add tables to see who is seated.</Empty>
      )}
    </Section>
  );
}

/** The oldest orders that still need someone. */
function OpenNow() {
  const { orders } = useLive();
  const open = orders?.filter((o) => o.status !== 'SERVED').slice(0, 5);
  if (!open?.length) return null;
  return (
    <Section title="Waiting longest" action={<Link to="/app/orders" className="text-sm font-medium text-brand hover:underline">All orders</Link>}>
      <ul className="-my-2 divide-y">
        {open.map((o) => (
          <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="w-20 font-medium">{o.order_number}</span>
            <span className="min-w-0 flex-1 truncate text-soft">Table {o.table_label}</span>
            <span className="text-soft max-sm:hidden">{ago(o.created_at)}</span>
            <OrderBadge status={o.status} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
