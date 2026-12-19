/**
 * What a plan can include. The codes must match the plans_known_features check in
 * supabase/migrations/0005_features_calls.sql (a test compares them).
 */
export const FEATURES = [
  { code: 'qr_ordering', name: 'QR ordering', detail: 'Guests order and pay from their phone' },
  { code: 'kitchen', name: 'Live kitchen board', detail: 'Orders appear with a sound and a timer' },
  { code: 'waiter_call', name: 'Call-waiter button', detail: 'Guests call for help, water or the bill' },
  { code: 'offers', name: 'Offers and discount codes', detail: 'Percentage or fixed, with dates' },
  { code: 'customers', name: 'Customer list', detail: 'Phone numbers and visit history' },
  { code: 'reports', name: 'Full reports and exports', detail: 'Any period, GST and CSV downloads' },
  { code: 'branding', name: 'Your brand', detail: 'Your colour on the menu and designer QR cards' },
  { code: 'backups', name: 'Backups and restore', detail: 'Weekly and on demand' },
] as const;

export type Feature = (typeof FEATURES)[number]['code'];

/** Included in every plan, so they are not stored on the plan. */
export const ALWAYS_INCLUDED = ['Waiter ordering on any phone', 'GST bills and receipt printing', 'UPI, cash and card payments', 'Today\'s sales dashboard'];
