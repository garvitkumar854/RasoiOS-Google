import type { Plan } from '../../shared/types';

const limit = (n: number | null, word: string) => (n ? `Up to ${n} ${word}` : `Unlimited ${word}`);

/** The limits of a plan, in words. */
export const planLimits = (p: Pick<Plan, 'max_tables' | 'max_staff' | 'max_menu_items'>) => [limit(p.max_tables, 'tables'), limit(p.max_staff, 'staff accounts'), limit(p.max_menu_items, 'dishes')];

/** For a table cell: "Unlimited" or the number. */
export const limitText = (n: number | null) => (n ? String(n) : 'Unlimited');
