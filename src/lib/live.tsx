import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { Order } from '../../shared/types';
import { ORDER_WITH_BILL } from './data';
import { useWorkspace } from './session';
import { run, supabase } from './supabase';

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
}

const Context = createContext<Live | null>(null);
const SOUND = 'rasoios-sound';

let audio: AudioContext | undefined;

/** Two short notes. Browsers only allow sound after the person has clicked something. */
export function chime() {
  audio ??= new AudioContext();
  void audio.resume();
  [880, 1175].forEach((hz, i) => {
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

/**
 * Open orders for the whole workspace, over one connection. The database sends each changed order
 * itself, so nothing is downloaded again. The list is loaded once more each time the connection opens.
 */
export function LiveOrders({ children }: { children: ReactNode }) {
  const { rid, can } = useWorkspace();
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND) === 'on');

  const query = useQuery({
    queryKey: ['open-orders', rid],
    staleTime: 2 * 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: connected ? false : 20_000,
    queryFn: () => run<Order[]>(supabase.from('orders').select(ORDER_WITH_BILL).eq('restaurant_id', rid).is('closed_at', null).order('created_at').limit(300)),
  });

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
      .subscribe((status) => {
        const ok = status === 'SUBSCRIBED';
        setConnected(ok);
        // Picks up anything that happened before the connection was ready.
        if (ok) void client.invalidateQueries({ queryKey: ['open-orders', rid] });
      });
    return () => void supabase.removeChannel(channel);
  }, [rid, client, kitchen]);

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
