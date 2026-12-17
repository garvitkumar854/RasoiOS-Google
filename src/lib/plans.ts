import type { Plan } from '../../shared/types';

/** What a plan includes, in words. Used wherever plans are shown. */
export const planLimits = (p: Plan) => [
  p.max_tables ? `Up to ${p.max_tables} tables` : 'Unlimited tables',
  p.max_staff ? `${p.max_staff} staff accounts` : 'Unlimited staff accounts',
  p.has_kds ? 'Live kitchen board' : 'Orders screen (no kitchen board)',
  ...(p.has_backups ? ['Backups and restore'] : []),
];
