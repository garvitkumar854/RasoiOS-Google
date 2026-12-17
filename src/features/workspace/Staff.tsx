import { useQuery } from '@tanstack/react-query';
import { Copy, KeyRound, MoreHorizontal, Plus, UserCheck, UserRoundCog, UserX } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ROLE_LABELS, STAFF_ROLES, type StaffRole } from '../../../shared/rbac';
import { staffSchema } from '../../../shared/schemas';
import type { StaffMember } from '../../../shared/types';
import { Avatar, Badge, Button, Card, Dialog, IconButton, Input, Loaded, Menu, Notice, PageHeader, Select } from '../../components/ui';
import { useAction } from '../../lib/data';
import { cn } from '../../lib/format';
import { useSession, useWorkspace } from '../../lib/session';
import { api, rpc, run, supabase } from '../../lib/supabase';

const ABOUT: Record<StaffRole, string> = {
  OWNER: 'Everything, including the plan',
  RESTAURANT_ADMIN: 'Everything except the plan',
  MANAGER: 'Orders, kitchen, billing, menu, tables, offers and reports',
  CASHIER: 'Bills, payments, customers and reports',
  WAITER: 'Takes orders and serves them',
  CHEF: 'Kitchen board only',
};
const CHOICES = STAFF_ROLES.filter((r) => r !== 'OWNER');

/** Easy to read out loud: no letters or digits that look alike. */
export function temporaryPassword(): string {
  const set = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => set[n % set.length]).join('');
}

export default function Staff() {
  const { rid, can, readOnly, role, subscription } = useWorkspace();
  const { me } = useSession();
  const query = useQuery({ queryKey: ['staff', rid], queryFn: () => rpc<StaffMember[]>('list_staff', { p_rid: rid }) });
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ name: string; email: string; password: string } | null>(null);
  const edit = can('staff:manage') && !readOnly;
  const update = useAction((a: { id: string; change: Partial<StaffMember> }) => run(supabase.from('memberships').update(a.change).eq('id', a.id)), { refresh: ['staff'], success: 'Saved' });
  const reset = useAction(async (m: StaffMember) => ({ name: m.full_name, email: m.email, ...(await api<{ password: string }>('/staff/reset-password', { restaurant_id: rid, user_id: m.user_id })) }), { onDone: setSecret });
  const active = query.data?.filter((m) => m.is_active).length;

  return (
    <>
      <PageHeader title="Staff" hint={active && `${active}${subscription.max_staff ? ` of ${subscription.max_staff}` : ''} active accounts`}>
        {edit && <Button onClick={() => setAdding(true)}><Plus /> Staff member</Button>}
      </PageHeader>
      <Loaded query={query}>
        {(list) => (
          <Card className="divide-y">
            {list.map((m) => {
              const mine = m.user_id === me?.profile.id;
              const locked = !edit || mine || m.role === 'OWNER' || (m.role === 'RESTAURANT_ADMIN' && role !== 'OWNER');
              return (
                <div key={m.id} className={cn('flex flex-wrap items-center gap-3 p-4', !m.is_active && 'opacity-60')}>
                  <Avatar name={m.full_name} path={m.avatar_path} className="size-10" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.full_name}{mine && ' (you)'}</p>
                    <p className="truncate text-sm text-soft">{m.email}</p>
                  </div>
                  {!m.is_active && <Badge>Off</Badge>}
                  {locked ? (
                    <Badge tone={m.role === 'OWNER' ? 'brand' : 'neutral'}>{ROLE_LABELS[m.role]}</Badge>
                  ) : (
                    <select aria-label={`Role of ${m.full_name}`} className="h-9 rounded-lg border bg-surface px-2 text-sm" value={m.role} onChange={(e) => update.mutate({ id: m.id, change: { role: e.target.value as StaffRole } })}>
                      {CHOICES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  )}
                  {!locked && (
                    <Menu
                      trigger={<IconButton label={`Options for ${m.full_name}`}><MoreHorizontal /></IconButton>}
                      items={[
                        { label: 'New temporary password', icon: <KeyRound />, onSelect: () => reset.mutate(m) },
                        m.is_active
                          ? { label: 'Turn off access', icon: <UserX />, danger: true, onSelect: () => update.mutate({ id: m.id, change: { is_active: false } }) }
                          : { label: 'Turn on access', icon: <UserCheck />, onSelect: () => update.mutate({ id: m.id, change: { is_active: true } }) },
                      ]}
                    />
                  )}
                </div>
              );
            })}
          </Card>
        )}
      </Loaded>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">What each role can do</h2>
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {STAFF_ROLES.map((r) => <div key={r} className="flex gap-3"><dt className="w-20 shrink-0 font-medium">{ROLE_LABELS[r]}</dt><dd className="text-soft">{ABOUT[r]}</dd></div>)}
        </dl>
      </section>
      {adding && <AddStaff onClose={() => setAdding(false)} onAdded={(s) => { setAdding(false); if (s) setSecret(s); }} />}
      {secret && <PasswordCard {...secret} onClose={() => setSecret(null)} />}
    </>
  );
}

/** Shown once. The password is not stored anywhere we could show it from again. */
export function PasswordCard({ name, email, password, onClose }: { name: string; email: string; password: string; onClose: () => void }) {
  const text = `RasoiOS sign in\n${location.origin}/login\nEmail: ${email}\nTemporary password: ${password}`;
  return (
    <Dialog open onClose={onClose} title={`Password for ${name}`} hint="Share it privately. It is shown only once." footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-4">
        <pre className="rounded-xl bg-sunken p-4 font-sans text-sm whitespace-pre-wrap">{text}</pre>
        <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(text).then(() => toast.success('Copied'), () => toast.error('Copying is blocked. Select the text instead.'))}><Copy /> Copy</Button>
        <p className="text-sm text-soft">They choose their own password when they first sign in.</p>
      </div>
    </Dialog>
  );
}

function AddStaff({ onClose, onAdded }: { onClose: () => void; onAdded: (s: { name: string; email: string; password: string } | null) => void }) {
  const { rid } = useWorkspace();
  const [role, setRole] = useState<StaffRole>('WAITER');
  const [password] = useState(temporaryPassword);
  const [error, setError] = useState('');
  const add = useAction(
    async (input: { full_name: string; email: string }) => ({ ...input, ...(await api<{ existing_account: boolean }>('/staff', input)) }),
    {
      refresh: ['staff', 'dashboard'],
      success: (r) => (r.existing_account ? 'Added. They sign in with the password they already use.' : 'Staff member added'),
      onDone: (r) => onAdded(r.existing_account ? null : { name: r.full_name, email: r.email, password }),
    }
  );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = staffSchema.safeParse({ ...Object.fromEntries(new FormData(e.currentTarget)), restaurant_id: rid, role, password });
    if (!input.success) return setError(input.error.issues[0].message);
    setError('');
    add.mutate(input.data);
  }
  return (
    <Dialog open onClose={onClose} title="Add a staff member" footer={<Button type="submit" form="staff" loading={add.isPending}><UserRoundCog /> Add</Button>}>
      <form id="staff" onSubmit={submit} className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <Input label="Full name" name="full_name" required autoFocus />
        <Input label="Email" name="email" type="email" required hint="They sign in with this. No email is sent." />
        <Input label="Mobile number" name="phone" type="tel" required />
        <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)} hint={ABOUT[role]}>
          {CHOICES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </Select>
      </form>
    </Dialog>
  );
}
