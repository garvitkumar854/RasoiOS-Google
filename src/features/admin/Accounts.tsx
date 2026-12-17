import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import type { Profile } from '../../../shared/types';
import { Pager } from '../../components/Pager';
import { Avatar, Badge, Button, Card, Confirm, Empty, Loaded, PageHeader } from '../../components/ui';
import { PAGE, useAction } from '../../lib/data';
import { formatDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { api, rpc, run, supabase } from '../../lib/supabase';
import { PasswordCard } from '../workspace/Staff';
import { SearchBox } from '../workspace/TakeOrder';

const STATUS = { PENDING: { label: 'Waiting', tone: 'warn' }, ACTIVE: { label: 'Active', tone: 'good' }, DISABLED: { label: 'Off', tone: 'neutral' } } as const;

export default function Accounts() {
  const { me } = useSession();
  const [page, setPage] = useState(0);
  const [find, setFind] = useState('');
  const [secret, setSecret] = useState<{ name: string; email: string; password: string } | null>(null);
  const text = useDeferredValue(find.trim().toLowerCase());
  const query = useQuery({
    queryKey: ['accounts', page, text],
    placeholderData: (prev) => prev,
    queryFn: () => {
      let q = supabase.from('profiles').select('*');
      if (text) q = q.ilike('email', `%${text.replace(/[%_,]/g, '')}%`);
      return run<Profile[]>(q.order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE));
    },
  });
  const status = useAction((a: { id: string; status: Profile['status'] }) => rpc('admin_set_user_status', { p_user_id: a.id, p_status: a.status }), { refresh: ['accounts', 'admin'], success: 'Done' });
  const reset = useAction(async (p: Profile) => ({ name: p.full_name, email: p.email, ...(await api<{ password: string }>('/admin/reset-password', { user_id: p.id })) }), { onDone: setSecret });

  return (
    <>
      <PageHeader title="Accounts" hint="Every owner and staff member.">
        <SearchBox label="Find an email" value={find} onChange={(v) => { setFind(v); setPage(0); }} />
      </PageHeader>
      <Loaded query={query}>
        {(rows) =>
          rows.length ? (
            <>
              <Card className="divide-y">
                {rows.slice(0, PAGE).map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                    <Avatar name={p.full_name} path={p.avatar_path} />
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">{p.full_name}</p>
                      <p className="break-words text-soft">{p.email}{p.phone && ` · ${p.phone}`}</p>
                    </div>
                    <span className="text-soft max-md:hidden">Joined {formatDate(p.created_at)}</span>
                    <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                    {p.id !== me!.profile.id &&
                      (p.status === 'ACTIVE' ? (
                        <div className="flex gap-2">
                          <Confirm title={`New password for ${p.full_name}?`} action="Make a password" onConfirm={() => reset.mutateAsync(p)} trigger={<Button size="sm" variant="secondary">New password</Button>}>
                            Their current password stops working. Check that you are really talking to them first.
                          </Confirm>
                          <Confirm title={`Turn off ${p.full_name}?`} action="Turn off" onConfirm={() => status.mutateAsync({ id: p.id, status: 'DISABLED' })} trigger={<Button size="sm" variant="ghost">Turn off</Button>}>
                            They lose access to every restaurant they work at.
                          </Confirm>
                        </div>
                      ) : (
                        <Button size="sm" onClick={() => status.mutate({ id: p.id, status: 'ACTIVE' })}>{p.status === 'PENDING' ? 'Approve' : 'Turn on'}</Button>
                      ))}
                  </div>
                ))}
              </Card>
              <Pager page={page} more={rows.length > PAGE} onChange={setPage} />
            </>
          ) : (
            <Empty title="Nobody found" />
          )
        }
      </Loaded>
      {secret && <PasswordCard {...secret} onClose={() => setSecret(null)} />}
    </>
  );
}
