import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConciergeBell, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import type { CallKind, GuestCall } from '../../../shared/types';
import { Dialog } from '../../components/ui';
import { CALL_KINDS } from '../../lib/calls';
import { ago, cn } from '../../lib/format';
import { rpc } from '../../lib/supabase';

/** The guest's open calls. Checked every 15 seconds while one is waiting and the page is on screen. */
export function useGuestCalls(initial: GuestCall[]) {
  const { slug = '', token = '' } = useParams();
  return useQuery({
    queryKey: ['guest-calls', token],
    initialData: initial,
    refetchInterval: (q) => (q.state.data?.length ? 15_000 : false),
    queryFn: () => rpc<GuestCall[]>('get_qr_calls', { p_slug: slug, p_token: token }),
  });
}

/** The floating "Call waiter" button and the sheet it opens. */
export function CallWaiter({ table, initial, lifted }: { table: string; initial: GuestCall[]; lifted: boolean }) {
  const { slug = '', token = '' } = useParams();
  const client = useQueryClient();
  const calls = useGuestCalls(initial);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<CallKind | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const list = calls.data ?? [];
  const coming = list.length > 0 && list.every((c) => c.status === 'ACKNOWLEDGED');
  const set = (next: GuestCall[]) => client.setQueryData(['guest-calls', token], next);

  async function call(kind: CallKind) {
    setBusy(kind);
    try {
      set(await rpc<GuestCall[]>('call_waiter', { p_slug: slug, p_token: token, p_kind: kind }));
      toast.success('The staff have been told', { description: `${CALL_KINDS[kind].ask} for table ${table}.` });
      setOpen(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function cancel(id: string) {
    try {
      set(await rpc<GuestCall[]>('cancel_qr_call', { p_slug: slug, p_token: token, p_id: id }));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn(
          'fixed right-4 z-20 flex h-12 animate-up items-center gap-2 rounded-full bg-ink pr-4 pl-2 text-sm font-semibold text-canvas shadow-lg ring-1 ring-black/10 transition-[bottom,transform] duration-300 hover:-translate-y-0.5 active:scale-95',
          lifted ? 'bottom-[calc(6rem+env(safe-area-inset-bottom))]' : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'
        )}
      >
        <span className={cn('relative grid size-8 place-items-center rounded-full text-white [&_svg]:size-[18px]', list.length ? (coming ? 'bg-good' : 'animate-ring bg-warn') : 'bg-brand text-on-brand')}>
          <ConciergeBell />
        </span>
        {list.length ? (coming ? 'On the way' : 'Waiter called') : 'Call waiter'}
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} title="How can we help?" hint={`Table ${table}. The staff see this at once.`}>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(CALL_KINDS) as CallKind[]).map((kind) => {
            const k = CALL_KINDS[kind];
            const asked = list.find((c) => c.kind === kind);
            return (
              <button
                key={kind}
                disabled={busy !== null}
                onClick={() => void call(kind)}
                className={cn(
                  'flex flex-col items-start gap-3 rounded-2xl border p-4 text-left text-sm font-semibold transition-all hover:border-brand/50 hover:shadow-sm active:scale-[0.98] disabled:opacity-60',
                  asked && 'border-warn/40 bg-warn-tint/50'
                )}
              >
                <span className={cn('grid size-10 place-items-center rounded-xl bg-brand-tint text-brand [&_svg]:size-5', busy === kind && 'animate-pulse')}>
                  <k.icon />
                </span>
                {k.ask}
                {asked && <span className="-mt-2 text-xs font-normal text-soft">{asked.status === 'ACKNOWLEDGED' ? 'Someone is coming' : `Asked ${ago(asked.created_at)}. Tap to remind`}</span>}
              </button>
            );
          })}
        </div>
        {list.length > 0 && (
          <ul className="mt-5 space-y-2">
            {list.map((c) => (
              <li key={c.id} className="flex items-center gap-3 rounded-xl bg-sunken/70 px-3 py-2 text-sm">
                <span className={cn('size-2 rounded-full', c.status === 'ACKNOWLEDGED' ? 'bg-good' : 'animate-pulse bg-warn')} />
                <span className="flex-1">
                  {CALL_KINDS[c.kind].ask} · <span className="text-soft">{c.status === 'ACKNOWLEDGED' ? 'on the way' : ago(c.created_at)}</span>
                </span>
                <button onClick={() => void cancel(c.id)} className="flex items-center gap-1 text-xs font-medium text-soft hover:text-ink">
                  <X className="size-3.5" /> Never mind
                </button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
