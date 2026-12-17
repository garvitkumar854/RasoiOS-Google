import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Circle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Dashboard as Data, Report } from '../../../shared/types';
import { change, RankedBars, SplitBar, Stat, TimeChart } from '../../components/charts';
import { OrderBadge } from '../../components/order';
import { buttonClass, Empty, Loaded, PageHeader, Section, Segmented, Skeleton } from '../../components/ui';
import { ago, dayIn, formatDay, inr, inrShort, plural } from '../../lib/format';
import { useLive } from '../../lib/live';
import { useWorkspace } from '../../lib/session';
import { rpc } from '../../lib/supabase';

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

export default function Dashboard() {
  const { rid, timezone, name, can } = useWorkspace();
  const [range, setRange] = useState<'7' | '30' | '90'>('7');
  const today = useQuery({ queryKey: ['dashboard', rid], refetchInterval: 2 * 60_000, refetchOnWindowFocus: true, queryFn: () => rpc<Data>('dashboard', { p_rid: rid }) });
  const trend = useQuery({
    queryKey: ['report', rid, range],
    placeholderData: (prev) => prev,
    staleTime: 5 * 60_000,
    queryFn: () => rpc<Report>('report_summary', { p_rid: rid, p_from: dayIn(timezone, 1 - Number(range)), p_to: dayIn(timezone) }),
  });

  return (
    <>
      <PageHeader title={name} hint={new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone }).format(new Date())}>
        {can('orders:create') && <Link to="/app/new-order" className={buttonClass()}>Take order</Link>}
      </PageHeader>

      <div className="space-y-5">
        <Loaded query={today} skeleton={<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>}>
          {(d) => {
            const day = change(d.today.revenue, d.yesterday_so_far, 'yesterday');
            const week = change(d.today.revenue, d.last_week_so_far, 'this day last week');
            const left = Object.entries(d.setup).filter(([, done]) => !done).length;
            return (
              <>
                {left > 0 && can('settings:write') && (
                  <Section title="Finish setting up" hint={`${5 - left} of 5 done`}>
                    <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                      {(Object.keys(STEPS) as (keyof Data['setup'])[]).map((k) => (
                        <li key={k}>
                          {d.setup[k] ? (
                            <span className="flex items-center gap-2.5 py-2 text-sm text-soft"><Check className="size-4 text-good" /> {STEPS[k].label}</span>
                          ) : (
                            <Link to={`/app/${STEPS[k].to}`} className="group flex items-center gap-2.5 py-2 text-sm font-medium hover:text-brand">
                              <Circle className="size-4 text-soft" /> {STEPS[k].label} <ArrowRight className="size-3.5 text-soft group-hover:text-brand" />
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat
                    label="Sales today"
                    value={inr(d.today.revenue)}
                    tone={day.tone}
                    note={<>{day.text}<span className="block text-soft">{week.text}</span></>}
                  />
                  <Stat label="Orders today" value={d.today.orders} note={`${d.open_orders} open now${d.today.cancelled ? `, ${d.today.cancelled} cancelled` : ''}`} />
                  <Stat label="Average bill" value={d.today.bills ? inr(Math.round(d.today.revenue / d.today.bills)) : '–'} note={`${plural(d.today.bills, 'bill')} paid`} />
                  <Link to="/app/billing" className="rounded-xl">
                    <Stat
                      className="h-full hover:border-brand"
                      label="Waiting for payment"
                      value={inr(d.unpaid_amount)}
                      tone={d.upi_to_verify ? 'warn' : undefined}
                      note={d.upi_to_verify ? `${d.upi_to_verify} UPI to check` : plural(d.unpaid_count, 'unpaid bill')}
                    />
                  </Link>
                </div>
                <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
                  <OpenNow />
                  <Section title="Right now">
                    <dl className="space-y-3 text-sm">
                      <div className="flex justify-between"><dt className="text-soft">Tables in use</dt><dd className="font-medium tabular-nums">{d.tables_busy} of {d.tables_total}</dd></div>
                      <div className="flex justify-between"><dt className="text-soft">Open orders</dt><dd className="font-medium tabular-nums">{d.open_orders}</dd></div>
                      <div className="flex justify-between"><dt className="text-soft">Items sold out</dt><dd className="font-medium tabular-nums">{d.sold_out}</dd></div>
                      <div className="flex justify-between"><dt className="text-soft">Discounts given today</dt><dd className="font-medium tabular-nums">{inr(d.today.discount)}</dd></div>
                    </dl>
                  </Section>
                </div>
              </>
            );
          }}
        </Loaded>

        <div className="flex items-center justify-between gap-3 pt-2">
          <h2 className="text-xl font-semibold">How it is going</h2>
          <Segmented label="Period" value={range} onChange={setRange} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} />
        </div>
        <Loaded query={trend} skeleton={<Skeleton className="h-72" />}>
          {(r) =>
            r.totals.orders ? (
              <div className="grid gap-5 lg:grid-cols-3">
                <Section title="Sales" hint={`${inr(r.totals.revenue)} in total. ${change(r.totals.revenue, r.previous.revenue, `the ${range} days before`).text}.`} className="lg:col-span-2">
                  <TimeChart name="Sales by day" points={r.days.map((d) => ({ label: formatDay(d.day), value: d.revenue }))} format={inr} axis={inrShort} />
                </Section>
                <Section title="How guests paid"><SplitBar parts={paymentParts(r.totals)} format={inr} /></Section>
                <Section title="Busy hours" hint="Orders by hour" className="lg:col-span-2">
                  <TimeChart type="bar" name="Orders by hour" points={hourPoints(r.hours)} format={(n) => plural(n, 'order')} axis={(n) => String(Math.round(n))} />
                </Section>
                <Section title="Best sellers">
                  <RankedBars rows={r.top_items.slice(0, 6).map((i) => ({ label: i.name, value: i.quantity, note: inrShort(i.revenue) }))} format={(n) => `${n} sold`} />
                </Section>
              </div>
            ) : (
              <Empty title="No orders in this period yet">Charts appear here after your first orders.</Empty>
            )
          }
        </Loaded>
      </div>
    </>
  );
}

/** The oldest orders that still need someone. */
function OpenNow() {
  const { orders } = useLive();
  const open = orders?.filter((o) => o.status !== 'SERVED').slice(0, 5);
  return (
    <Section title="Waiting longest" action={<Link to="/app/orders" className="text-sm font-medium text-brand hover:underline">All orders</Link>}>
      {open?.length ? (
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
      ) : (
        <p className="text-sm text-soft">No orders are waiting.</p>
      )}
    </Section>
  );
}
