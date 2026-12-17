import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Bill, Category, DiningArea, DiningTable, MenuItem, Order, Plan, PlatformSettings, Restaurant, RestaurantSettings } from '../../shared/types';
import { useWorkspace } from './session';
import { run, supabase } from './supabase';

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } });

/**
 * Loads one or more pages of a table for the open restaurant. Row Level Security already limits
 * the rows; the filter is there so people with several restaurants see one at a time.
 */
function useRows<T>(key: string, table: string, order: string, select = '*', staleTime = 5 * 60_000) {
  const { rid } = useWorkspace();
  return useQuery({ queryKey: [key, rid], staleTime, queryFn: () => run<T[]>(supabase.from(table).select(select).eq('restaurant_id', rid).order(order)) });
}

export const useCategories = () => useRows<Category>('categories', 'menu_categories', 'sort_order');
export const useMenuItems = () => useRows<MenuItem>('items', 'menu_items', 'sort_order');
export const useAreas = () => useRows<DiningArea>('areas', 'dining_areas', 'sort_order');
export const useTables = () => useRows<DiningTable>('tables', 'dining_tables', 'number');

export function useRestaurant() {
  const { rid } = useWorkspace();
  return useQuery({
    queryKey: ['restaurant', rid],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [restaurant, settings] = await Promise.all([
        run<Restaurant>(supabase.from('restaurants').select('*').eq('id', rid).single()),
        run<RestaurantSettings>(supabase.from('restaurant_settings').select('*').eq('restaurant_id', rid).single()),
      ]);
      return { restaurant, settings };
    },
  });
}

export const usePlans = () => useQuery({ queryKey: ['plans'], staleTime: 10 * 60_000, queryFn: () => run<Plan[]>(supabase.from('plans').select('*').order('sort_order')) });
export const usePlatform = () => useQuery({ queryKey: ['platform'], staleTime: 10 * 60_000, queryFn: () => run<PlatformSettings>(supabase.from('platform_settings').select('*').single()) });

/** Runs a change, refreshes the named lists and shows the outcome. */
export function useAction<A = void, R = unknown>(fn: (arg: A) => Promise<R>, options: { refresh?: string[]; success?: string | ((r: R) => string); onDone?: (r: R) => void } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result) => {
      await Promise.all((options.refresh ?? []).map((key) => client.invalidateQueries({ queryKey: [key] })));
      if (options.success) toast.success(typeof options.success === 'string' ? options.success : options.success(result));
      options.onDone?.(result);
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

export const ORDER_WITH_BILL = '*, bill:bills(*)';

export const PAGE = 40;

export function useOrderHistory(page: number, status: string, search: string) {
  const { rid } = useWorkspace();
  return useQuery({
    queryKey: ['order-history', rid, page, status, search],
    placeholderData: (prev) => prev,
    queryFn: () => {
      let q = supabase.from('orders').select(ORDER_WITH_BILL).eq('restaurant_id', rid);
      if (status) q = q.eq('status', status);
      if (search) q = q.ilike('order_number', `%${search.replace(/[%_,]/g, '')}%`);
      return run<Order[]>(q.order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE));
    },
  });
}

export function useBills(page: number, filter: 'unpaid' | 'paid' | 'all', search: string) {
  const { rid } = useWorkspace();
  return useQuery({
    queryKey: ['bills', rid, page, filter, search],
    placeholderData: (prev) => prev,
    queryFn: () => {
      let q = supabase.from('bills').select('*').eq('restaurant_id', rid);
      if (filter === 'unpaid') q = q.in('status', ['PENDING', 'PARTIAL']);
      if (filter === 'paid') q = q.eq('status', 'PAID');
      if (search) q = q.ilike('bill_number', `%${search.replace(/[%_,]/g, '')}%`);
      return run<Bill[]>(q.order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE));
    },
  });
}
