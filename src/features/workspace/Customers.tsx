import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import type { Customer } from '../../../shared/types';
import { Pager } from '../../components/Pager';
import { Button, Card, Empty, Loaded, PageHeader } from '../../components/ui';
import { Upgrade } from '../../components/Upgrade';
import { downloadCsv } from '../../lib/csv';
import { PAGE, useAction } from '../../lib/data';
import { formatDate } from '../../lib/format';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';
import { SearchBox } from './TakeOrder';
import { Illustration } from '../../components/Illustration';

function CustomersScreen() {
  const { rid, slug, can } = useWorkspace();
  const [page, setPage] = useState(0);
  const [find, setFind] = useState('');
  const text = useDeferredValue(find.trim());
  const query = useQuery({
    queryKey: ['customers', rid, page, text],
    placeholderData: (prev) => prev,
    queryFn: () => {
      let q = supabase.from('customers').select('*').eq('restaurant_id', rid);
      if (text) q = /\d{3}/.test(text) ? q.ilike('phone', `%${text.replace(/[^\d+]/g, '')}%`) : q.ilike('name', `%${text.replace(/[%_,]/g, '')}%`);
      return run<Customer[]>(q.order('last_visit_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE));
    },
  });
  const exportAll = useAction(async () => {
    const rows: Customer[] = [];
    for (let from = 0; ; from += 1000) {
      const part = await run<Customer[]>(supabase.from('customers').select('*').eq('restaurant_id', rid).order('id').range(from, from + 999));
      rows.push(...part);
      if (part.length < 1000) break;
    }
    downloadCsv(`${slug}-customers`, rows, { Name: (c) => c.name, Phone: (c) => c.phone, Visits: (c) => c.visit_count, 'Last visit': (c) => formatDate(c.last_visit_at) });
  });

  return (
    <>
      <PageHeader title="Customers" hint="Guests who left a phone number with an order.">
        <SearchBox label="Find a name or phone" value={find} onChange={(v) => { setFind(v); setPage(0); }} />
        {can('settings:write') && <Button variant="secondary" loading={exportAll.isPending} onClick={() => exportAll.mutate()}><Download /> Export</Button>}
      </PageHeader>
      <Loaded query={query}>
        {(rows) =>
          rows.length ? (
            <>
              <Card className="divide-y">
                {rows.slice(0, PAGE).map((c) => (
                  <div key={c.id} className="flex items-center gap-4 px-4 py-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="text-soft hover:text-brand">{c.phone}</a>
                    </span>
                    <span className="text-soft max-sm:hidden">Last visit {formatDate(c.last_visit_at)}</span>
                    <span className="w-20 text-right font-medium tabular-nums">{c.visit_count} {c.visit_count === 1 ? 'visit' : 'visits'}</span>
                  </div>
                ))}
              </Card>
              <Pager page={page} more={rows.length > PAGE} onChange={setPage} />
            </>
          ) : (
            <Empty art={<Illustration name={text ? 'search' : 'table'} />} title={text ? 'Nobody matches' : 'No customers yet'}>Ask for a phone number when you take an order, or turn it on for QR orders in Settings.</Empty>
          )
        }
      </Loaded>
    </>
  );
}

/** Shown only on plans that include customers. */
export default function Customers() {
  const { has } = useWorkspace();
  if (has('customers')) return <CustomersScreen />;
  return (
    <>
      <PageHeader title="Customers" />
      <Upgrade feature="customers">See every guest who left a phone number, how often they visit and when they last came</Upgrade>
    </>
  );
}
