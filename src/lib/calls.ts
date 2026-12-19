import { ConciergeBell, GlassWater, LucideIcon, ReceiptText, Utensils } from 'lucide-react';
import type { CallKind } from '../../shared/types';

/** What a guest can ask for from the QR menu, in the guest's words and the staff's. */
export const CALL_KINDS: Record<CallKind, { ask: string; staff: string; icon: LucideIcon }> = {
  WAITER: { ask: 'Call the waiter', staff: 'needs a waiter', icon: ConciergeBell },
  BILL: { ask: 'Ask for the bill', staff: 'asks for the bill', icon: ReceiptText },
  WATER: { ask: 'Water, please', staff: 'asks for water', icon: GlassWater },
  CUTLERY: { ask: 'Cutlery or napkins', staff: 'needs cutlery', icon: Utensils },
};
