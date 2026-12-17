import { useQuery } from '@tanstack/react-query';
import type { PlatformSettings } from '../../../shared/types';
import { Button, Input, Loaded, PageHeader, Section, Textarea } from '../../components/ui';
import { useAction, usePlatform } from '../../lib/data';
import { formatDateTime } from '../../lib/format';
import { run, supabase } from '../../lib/supabase';

interface Log {
  id: number;
  action: string;
  detail: Record<string, unknown>;
  created_at: string;
}

const sentence = (action: string) => action.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export default function Platform() {
  const query = usePlatform();
  const log = useQuery({ queryKey: ['audit'], queryFn: () => run<Log[]>(supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(60)) });
  const save = useAction((f: Partial<PlatformSettings>) => run(supabase.from('platform_settings').update(f).eq('id', true)), { refresh: ['platform'], success: 'Saved' });
  return (
    <>
      <PageHeader title="Platform" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Settings">
          <Loaded query={query}>
            {(s) => (
              <form
                className="grid gap-4 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const text = (k: string) => String(f.get(k)).trim();
                  save.mutate({
                    payment_instructions: text('pay'),
                    support_email: text('email'),
                    support_phone: text('phone'),
                    grace_days: Number(text('grace')),
                    inactivity_days: Number(text('quiet')),
                    archive_after_days: Number(text('archive')),
                  });
                }}
              >
                <Textarea wrapClass="sm:col-span-2" label="How restaurants pay you" name="pay" rows={4} defaultValue={s.payment_instructions} placeholder="UPI ID or bank details, and what to write in the note" hint="Shown to an owner after they choose a paid plan." />
                <Input label="Support email" name="email" type="email" defaultValue={s.support_email} />
                <Input label="Support phone" name="phone" type="tel" defaultValue={s.support_phone} />
                <Input label="Extra days after a plan ends" name="grace" type="number" min={0} max={30} defaultValue={s.grace_days} required />
                <Input label="Mark as not used after days" name="quiet" type="number" min={1} max={365} defaultValue={s.inactivity_days} required />
                <Input wrapClass="sm:col-span-2" label="Archive orders after days" name="archive" type="number" min={30} max={3650} defaultValue={s.archive_after_days} required hint="Older orders move to a file in Backups, which keeps the database small. Bills and reports stay." />
                <Button type="submit" className="w-fit" loading={save.isPending}>Save changes</Button>
              </form>
            )}
          </Loaded>
        </Section>
        <Section title="Activity log" hint="The last 60 important actions.">
          <Loaded query={log}>
            {(rows) =>
              rows.length ? (
                <ul className="-my-2 max-h-[34rem] divide-y overflow-y-auto text-sm">
                  {rows.map((r) => (
                    <li key={r.id} className="py-2.5">
                      <div className="flex justify-between gap-3">
                        <span className="font-medium">{sentence(r.action)}</span>
                        <time className="shrink-0 text-soft">{formatDateTime(r.created_at)}</time>
                      </div>
                      <p className="truncate text-xs text-soft">{Object.entries(r.detail).map(([k, v]) => `${k}: ${String(v)}`).join(', ')}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-soft">Nothing yet.</p>
              )
            }
          </Loaded>
        </Section>
      </div>
    </>
  );
}
