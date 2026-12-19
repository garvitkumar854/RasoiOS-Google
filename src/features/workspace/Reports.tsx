import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { useState } from 'react';
import type { Bill, Report } from '../../../shared/types';
import { change, RankedBars, SplitBar, Stat, TimeChart } from '../../components/charts';
import { Button, Empty, Loaded, Menu, PageHeader, Section, Segmented, Skeleton } from '../../components/ui';
import { Upgrade } from '../../components/Upgrade';
import { downloadCsv } from '../../lib/csv';
import { useAction } from '../../lib/data';
import { dayIn, dayStart, formatDateTime, formatDay, inr, inrShort, plural } from '../../lib/format';
import { useWorkspace } from '../../lib/session';
import { rpc, run, supabase } from '../../lib/supabase';
import { hourPoints, paymentParts } from './Dashboard';

type Range = 'today' | '7' | '30' | '90' | 'month' | 'custom';

function ReportsScreen() {
  const { rid, timezone, slug } = useWorkspace();
  const today = dayIn(timezone);
  const [range, setRange] = useState<Range>('7');
  const [custom, setCustom] = useState({ from: dayIn(timezone, -6), to: today });
  const from = range === 'custom' ? custom.from : range === 'today' ? today : range === 'month' ? `${today.slice(0, 8)}01` : dayIn(timezone, 1 - Number(range));
  const to = range === 'custom' ? custom.to : today;
  const valid = from <= to;
  const query = useQuery({ queryKey: ['report', rid, from, to], enabled: valid, placeholderData: (prev) => prev, queryFn: () => rpc<Report>('report_summary', { p_rid: rid, p_from: from, p_to: to }) });
  const file = `${slug}-${from}-to-${to}`;

  const bills = useAction(async () => {
    const rows: Bill[] = [];
    for (let i = 0; ; i += 1000) {
      const part = await run<Bill[]>(
        supabase.from('bills').select('*').eq('restaurant_id', rid).eq('status', 'PAID').gte('paid_at', dayStart(from, timezone).toISOString()).lt('paid_at', dayStart(to, timezone, 1).toISOString()).order('paid_at').order('id').range(i, i + 999)
      );
      rows.push(...part);
      if (part.length < 1000) break;
    }
    downloadCsv(`${file}-bills`, rows, {
      Invoice: (b) => b.bill_number, Order: (b) => b.order_number, Table: (b) => b.table_label, 'Paid at': (b) => formatDateTime(b.paid_at!), Subtotal: (b) => b.subtotal, Offer: (b) => b.offer_code, Discount: (b) => b.discount,
      'Service charge': (b) => b.service_charge, Taxable: (b) => Math.round((b.taxable + b.service_charge) * 100) / 100, 'CGST %': (b) => b.cgst_percent, CGST: (b) => b.cgst, 'SGST %': (b) => b.sgst_percent, SGST: (b) => b.sgst, Total: (b) => b.total,
    });
  });

  return (
    <>
      <PageHeader title="Reports" hint="Days start and end at midnight in your timezone.">
        <Button variant="secondary" onClick={() => print()}><Printer /> Print</Button>
        <Menu
          trigger={<Button disabled={!query.data} loading={bills.isPending}><Download /> Export</Button>}
          items={[
            { label: 'Daily totals', onSelect: () => downloadCsv(`${file}-days`, query.data!.days, { Day: (d) => d.day, Orders: (d) => d.orders, 'Bills paid': (d) => d.bills, Sales: (d) => d.revenue, Discount: (d) => d.discount, 'Service charge': (d) => d.service_charge, CGST: (d) => d.cgst, SGST: (d) => d.sgst, Cash: (d) => d.cash, UPI: (d) => d.upi, Card: (d) => d.card }) },
            { label: 'Every bill (for GST)', onSelect: () => bills.mutate() },
            { label: 'Best sellers', onSelect: () => downloadCsv(`${file}-items`, query.data!.top_items, { Item: (i) => i.name, Sold: (i) => i.quantity, Sales: (i) => i.revenue }) },
          ]}
        />
      </PageHeader>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented label="Period" value={range} onChange={setRange} options={[{ value: 'today', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: 'month', label: 'This month' }, { value: '90', label: '90 days' }, { value: 'custom', label: 'Custom' }]} />
        {range === 'custom' && (
          <div className="flex items-center gap-2 text-sm">
            <input type="date" aria-label="From" className="h-10 rounded-lg border bg-surface px-3" max={today} value={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            to
            <input type="date" aria-label="To" className="h-10 rounded-lg border bg-surface px-3" max={today} value={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          </div>
        )}
      </div>
      {!valid ? (
        <Empty title="The first date must be before the last date" />
      ) : (
        <Loaded query={query} skeleton={<Skeleton className="h-96" />}>
          {(r) => {
            const t = r.totals;
            const sales = change(t.revenue, r.previous.revenue, 'the period before');
            const orders = change(t.orders, r.previous.orders, 'the period before');
            return (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat label="Sales" value={inr(t.revenue)} note={sales.text} tone={sales.tone} />
                  <Stat label="Orders" value={t.orders} note={t.orders || r.previous.orders ? orders.text : undefined} tone={orders.tone} />
                  <Stat label="Average bill" value={t.bills ? inr(Math.round(t.revenue / t.bills)) : '–'} note={`${plural(t.bills, 'bill')} paid`} />
                  <Stat label="Cancelled" value={t.cancelled} note={t.orders ? `${Math.round((t.cancelled / t.orders) * 100)}% of orders` : undefined} />
                </div>
                <div className="grid gap-5 lg:grid-cols-3">
                  <Section title="Sales by day" className="lg:col-span-2">
                    <TimeChart name="Sales by day" type={r.days.length < 8 ? 'bar' : 'line'} points={r.days.map((d) => ({ label: formatDay(d.day), value: d.revenue }))} format={inr} axis={inrShort} />
                  </Section>
                  <Section title="How guests paid"><SplitBar parts={paymentParts(t)} format={inr} /></Section>
                  <Section title="Busy hours" hint="Orders by hour" className="lg:col-span-2">
                    {hourPoints(r.hours).length ? <TimeChart type="bar" name="Orders by hour" points={hourPoints(r.hours)} format={(n) => plural(n, 'order')} axis={(n) => String(Math.round(n))} /> : <p className="text-sm text-soft">No orders in this period.</p>}
                  </Section>
                  <Section title="Tax and discounts">
                    <dl className="space-y-2.5 text-sm">
                      {([['Taxable sales', t.taxable + t.service_charge], ['CGST', t.cgst], ['SGST', t.sgst], ['Service charge', t.service_charge], ['Discounts given', t.discount]] as const).map(([k, v]) => (
                        <div key={k} className="flex justify-between"><dt className="text-soft">{k}</dt><dd className="font-medium tabular-nums">{inr(Math.round(v * 100) / 100)}</dd></div>
                      ))}
                    </dl>
                    <p className="mt-4 text-xs text-soft">A summary for your accountant, not a GST return.</p>
                  </Section>
                </div>
                <div className="grid gap-5 lg:grid-cols-3">
                  <Section title="Best sellers">
                    {r.top_items.length ? <RankedBars rows={r.top_items.slice(0, 10).map((i) => ({ label: i.name, value: i.quantity, note: inrShort(i.revenue) }))} format={(n) => `${n} sold`} /> : <p className="text-sm text-soft">Nothing sold in this period.</p>}
                  </Section>
                  <Section title="Day by day" className="min-w-0 lg:col-span-2">
                    <div className="max-h-96 overflow-auto">
                      <table className="w-full text-right text-sm tabular-nums">
                        <thead className="sticky top-0 bg-surface text-soft">
                          <tr>{['Day', 'Orders', 'Bills', 'Tax', 'Sales'].map((h) => <th key={h} className="py-2 pr-3 font-medium first:text-left last:pr-0">{h}</th>)}</tr>
                        </thead>
                        <tbody className="divide-y">
                          {[...r.days].reverse().map((d) => (
                            <tr key={d.day}>
                              <td className="py-2 text-left whitespace-nowrap">{formatDay(d.day)}</td>
                              <td className="py-2 pr-3">{d.orders}</td>
                              <td className="py-2 pr-3">{d.bills}</td>
                              <td className="py-2 pr-3">{inr(Math.round((d.cgst + d.sgst) * 100) / 100)}</td>
                              <td className="py-2 font-medium">{inr(d.revenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Section>
                </div>
              </div>
            );
          }}
        </Loaded>
      )}
    </>
  );
}

/** Shown only on plans that include reports. */
export default function Reports() {
  const { has } = useWorkspace();
  if (has('reports')) return <ReportsScreen />;
  return (
    <>
      <PageHeader title="Reports" />
      <Upgrade feature="reports">Sales for any period, GST summaries for your accountant and CSV downloads. The dashboard still shows the last 7 days</Upgrade>
    </>
  );
}
