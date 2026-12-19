import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Order, ServiceCall } from '../../shared/types';
import { CALL_KINDS } from './calls';
import { ORDER_WITH_BILL } from './data';
import { useWorkspace } from './session';
import { rpc, run, supabase } from './supabase';

interface Live {
  orders: Order[] | undefined;
  error: Error | null;
  refetch: () => unknown;
  /** True while changes arrive instantly. Otherwise the list reloads every 20 seconds. */
  connected: boolean;
  sound: boolean;
  setSound: (on: boolean) => void;
  /** Puts the result of our own change on screen at once. */
  patch: (order: Partial<Order> & { id: string }) => void;
  /** Guests asking for a waiter, water or the bill, oldest first. Empty for roles that do not serve tables. */
  calls: ServiceCall[];
  /** "On my way" (done = false) or "Done". Shown at once, undone if it fails. */
  answer: (id: string, done: boolean) => Promise<void>;
}

const Context = createContext<Live | null>(null);
const SOUND = 'rasoios-sound';

let audio: AudioContext | undefined;

/** Two short notes for an order, three rising ones for a guest calling. Browsers only allow sound after a click. */
export function chime(notes = [880, 1175]) {
  audio ??= new AudioContext();
  void audio.resume();
  notes.forEach((hz, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    const at = audio!.currentTime + i * 0.18;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
    osc.connect(gain).connect(audio!.destination);
    osc.start(at);
    osc.stop(at + 0.35);
  });
}

/** Adds, replaces or removes one order in the list of open orders. */
function merge(list: Order[] = [], change: Partial<Order> & { id: string }): Order[] {
  const known = list.find((o) => o.id === change.id);
  if (!known && !change.items) return list; // a change to an older order that is not on screen
  const next = { bill: null, ...known, ...change } as Order;
  if (change.bill === undefined && known) next.bill = known.bill;
  if (next.closed_at) return list.filter((o) => o.id !== next.id);
  return known ? list.map((o) => (o === known ? next : o)) : [...list, next];
}

function mergeCall(list: ServiceCall[] = [], call: ServiceCall): ServiceCall[] {
  const rest = list.filter((c) => c.id !== call.id);
  return call.status === 'DONE' ? rest : [...rest, call].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

const since = () => new Date(Date.now() - 3 * 3_600_000).toISOString();

/**
 * Open orders for the whole workspace, over one connection. The database sends each changed order
 * itself, so nothing is downloaded again. The list is loaded once more each time the connection opens.
 */
export function LiveOrders({ children }: { children: ReactNode }) {
  const { rid, can } = useWorkspace();
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND) === 'on');
  // The toast button is created once per call, so it reaches the latest answer() through a ref.
  const answerRef = useRef<(id: string, done: boolean) => Promise<void>>(async () => {});

  const query = useQuery({
    queryKey: ['open-orders', rid],
    staleTime: 2 * 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: connected ? false : 20_000,
    queryFn: () => run<Order[]>(supabase.from('orders').select(ORDER_WITH_BILL).eq('restaurant_id', rid).is('closed_at', null).order('created_at').limit(300)),
  });

  const serves = can('tables:read');
  const calls = useQuery({
    queryKey: ['calls', rid],
    enabled: serves,
    staleTime: 2 * 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: connected ? false : 20_000,
    queryFn: () => run<ServiceCall[]>(supabase.from('service_calls').select('*').eq('restaurant_id', rid).neq('status', 'DONE').gte('created_at', since()).order('created_at')),
  });

  async function answer(id: string, done: boolean) {
    const key = ['calls', rid];
    const before = client.getQueryData<ServiceCall[]>(key);
    const call = before?.find((c) => c.id === id);
    if (call) client.setQueryData<ServiceCall[]>(key, (list) => mergeCall(list, { ...call, status: done ? 'DONE' : 'ACKNOWLEDGED' }));
    try {
      await rpc('answer_call', { p_id: id, p_done: done });
    } catch (err) {
      client.setQueryData(key, before);
      toast.error((err as Error).message);
    }
  }

  answerRef.current = answer;
  const kitchen = can('kitchen:update');
  useEffect(() => {
    const channel = supabase
      .channel(`restaurant:${rid}`, { config: { private: true } })
      .on('broadcast', { event: 'order' }, ({ payload }) => {
        const order = payload as Order;
        const known = client.getQueryData<Order[]>(['open-orders', rid])?.some((o) => o.id === order.id);
        client.setQueryData<Order[]>(['open-orders', rid], (list) => merge(list, order));
        if (!known && order.status === 'PENDING' && (kitchen || order.source === 'QR')) {
          toast(`New order ${order.order_number}`, { description: `Table ${order.table_label}`, id: order.id });
          if (localStorage.getItem(SOUND) === 'on') chime();
        }
      })
      .on('broadcast', { event: 'call' }, ({ payload }) => {
        if (!serves) return;
        const call = payload as ServiceCall;
        const known = client.getQueryData<ServiceCall[]>(['calls', rid])?.find((c) => c.id === call.id);
        client.setQueryData<ServiceCall[]>(['calls', rid], (list) => mergeCall(list, call));
        // New, or asked again after someone said they were coming.
        if (call.status === 'OPEN' && (!known || call.repeats > known.repeats)) {
          const kind = CALL_KINDS[call.kind];
          toast(`Table ${call.table_label} ${kind.staff}`, {
            id: call.id,
            description: call.repeats ? 'Asked again' : undefined,
            duration: 15_000,
            action: { label: 'On my way', onClick: () => void answerRef.current(call.id, false) },
          });
          if (localStorage.getItem(SOUND) === 'on') chime([660, 880, 1100]);
        }
      })
      .subscribe((status) => {
        const ok = status === 'SUBSCRIBED';
        setConnected(ok);
        // Picks up anything that happened before the connection was ready.
        if (ok) void client.invalidateQueries({ queryKey: ['open-orders', rid] });
        if (ok && serves) void client.invalidateQueries({ queryKey: ['calls', rid] });
      });
    return () => void supabase.removeChannel(channel);
  }, [rid, client, kitchen, serves]);

  return (
    <Context
      value={{
        orders: query.data,
        error: query.error,
        refetch: query.refetch,
        connected,
        sound,
        setSound: (on) => {
          localStorage.setItem(SOUND, on ? 'on' : 'off');
          setSound(on);
          if (on) chime();
        },
        patch: (order) => client.setQueryData<Order[]>(['open-orders', rid], (list) => merge(list, order)),
        calls: calls.data ?? [],
        answer,
      }}
    >
      {children}
    </Context>
  );
}

export function useLive(): Live {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useLive needs LiveOrders');
  return ctx;
}
