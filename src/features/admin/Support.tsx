import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { Badge, buttonClass, Card, Empty, Loaded, PageHeader } from '../../components/ui';
import { useAction } from '../../lib/data';
import { formatDateTime } from '../../lib/format';
import { run, supabase } from '../../lib/supabase';

interface Request {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  created_at: string;
}

export default function Support() {
  const query = useQuery({ queryKey: ['support'], queryFn: () => run<Request[]>(supabase.from('support_requests').select('*').order('created_at', { ascending: false }).limit(100)) });
  const update = useAction((a: { id: string; status: string }) => run(supabase.from('support_requests').update({ status: a.status }).eq('id', a.id)), { refresh: ['support', 'admin'], success: 'Saved' });
  return (
    <>
      <PageHeader title="Support" hint="Messages from the contact page. Reply from your own email." />
      <Loaded query={query}>
        {(rows) =>
          rows.length ? (
            <div className="space-y-3">
              {rows.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="mr-auto font-semibold">{r.subject}</h2>
                    {r.status === 'OPEN' && <Badge tone="brand">New</Badge>}
                    <select aria-label="Status" className="h-9 rounded-lg border bg-surface px-2 text-sm" value={r.status} onChange={(e) => update.mutate({ id: r.id, status: e.target.value })}>
                      <option value="OPEN">New</option>
                      <option value="IN_PROGRESS">Working on it</option>
                      <option value="RESOLVED">Done</option>
                    </select>
                    <a className={buttonClass('secondary', 'sm')} href={`mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`Re: ${r.subject}`)}`}>Reply</a>
                  </div>
                  <p className="mt-1 text-sm text-soft">{r.name} · {r.email} · {formatDateTime(r.created_at)}</p>
                  <p className="mt-3 text-sm whitespace-pre-line">{r.message}</p>
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon={<Inbox />} title="No messages" />
          )
        }
      </Loaded>
    </>
  );
}
