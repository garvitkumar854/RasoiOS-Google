import { BellRing, Check, Footprints } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ServiceCall } from '../../../shared/types';
import { Illustration } from '../../components/Illustration';
import { Button, IconButton, Popover } from '../../components/ui';
import { CALL_KINDS } from '../../lib/calls';
import { ago, cn } from '../../lib/format';
import { useLive } from '../../lib/live';

/** Re-draws every 30 seconds so "2 min ago" stays true. */
function useTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
}

export function CallList({ calls, compact }: { calls: ServiceCall[]; compact?: boolean }) {
  const { answer } = useLive();
  useTick();
  if (!calls.length)
    return (
      <div className="flex flex-col items-center px-4 py-6 text-center">
        <Illustration name="bell" className="h-16" />
        <p className="text-sm font-medium">No one is calling</p>
        <p className="text-xs text-soft">When a guest taps "Call waiter" on the QR menu, it shows here with a sound.</p>
      </div>
    );
  return (
    <ul className={cn('divide-y', compact && '-my-2')}>
      {calls.map((c) => {
        const kind = CALL_KINDS[c.kind];
        const coming = c.status === 'ACKNOWLEDGED';
        return (
          <li key={c.id} className="flex animate-up items-center gap-3 py-2.5">
            <span className={cn('relative grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px]', coming ? 'bg-sunken text-soft' : 'animate-ring bg-warn-tint text-warn')}>
              <kind.icon />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">
                Table {c.table_label} <span className="font-normal text-soft">{kind.staff}</span>
              </p>
              <p className="text-xs text-soft">
                {ago(c.created_at)}
                {c.repeats > 0 && ` · asked ${c.repeats + 1} times`}
                {coming && ' · someone is on the way'}
              </p>
            </div>
            {!coming && (
              <IconButton label={`On my way to table ${c.table_label}`} variant="secondary" size="sm" className="size-9" onClick={() => void answer(c.id, false)}>
                <Footprints />
              </IconButton>
            )}
            <Button size="sm" variant={coming ? 'primary' : 'secondary'} onClick={() => void answer(c.id, true)}>
              <Check /> Done
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** The bell in the header. It rings while a guest is waiting. */
export function CallsButton() {
  const { calls } = useLive();
  const waiting = calls.filter((c) => c.status === 'OPEN').length;
  return (
    <Popover
      trigger={
        <button
          aria-label={calls.length ? `${calls.length} guests calling` : 'Guest calls'}
          className={cn('relative grid size-10 place-items-center rounded-[10px] transition-colors hover:bg-sunken', waiting ? 'text-warn' : 'text-soft hover:text-ink')}
        >
          <BellRing key={waiting} className={cn('size-[18px]', waiting > 0 && 'animate-ring-bell')} />
          {calls.length > 0 && (
            <span className={cn('absolute top-1 right-1 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-bold tabular-nums', waiting ? 'animate-ring bg-warn text-white dark:text-black' : 'bg-sunken text-soft')}>
              {calls.length}
            </span>
          )}
        </button>
      }
    >
      <div className="border-b px-4 py-3">
        <p className="font-display font-semibold">Guest calls</p>
        <p className="text-xs text-soft">From the call-waiter button on the QR menu</p>
      </div>
      <div className="max-h-[60vh] overflow-y-auto px-4 py-2">
        <CallList calls={calls} />
      </div>
    </Popover>
  );
}
