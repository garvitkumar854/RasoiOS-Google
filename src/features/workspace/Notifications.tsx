import { Bell } from 'lucide-react';
import { Button, Card, Empty, Loaded, PageHeader } from '../../components/ui';
import { useAction } from '../../lib/data';
import { cn, formatDateTime } from '../../lib/format';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';
import { useNotifications } from './Shell';

export default function Notifications() {
  const { rid } = useWorkspace();
  const query = useNotifications();
  const read = useAction(() => run(supabase.from('notifications').update({ is_read: true }).eq('restaurant_id', rid).eq('is_read', false)), { refresh: ['notifications'] });
  return (
    <>
      <PageHeader title="Notifications">
        {query.data?.some((n) => !n.is_read) && <Button variant="secondary" loading={read.isPending} onClick={() => read.mutate()}>Mark all as read</Button>}
      </PageHeader>
      <Loaded query={query}>
        {(list) =>
          list.length ? (
            <Card className="divide-y">
              {list.map((n) => (
                <div key={n.id} className="flex gap-3 p-4">
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.is_read ? 'bg-transparent' : 'bg-brand')} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.title}</p>
                    <p className="text-sm whitespace-pre-line text-soft">{n.message}</p>
                  </div>
                  <time className="text-xs whitespace-nowrap text-soft">{formatDateTime(n.created_at)}</time>
                </div>
              ))}
            </Card>
          ) : (
            <Empty icon={<Bell />} title="Nothing new">Messages about your plan and account appear here.</Empty>
          )
        }
      </Loaded>
    </>
  );
}
