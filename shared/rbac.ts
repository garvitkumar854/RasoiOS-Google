/** Must match private.role_permissions in supabase/migrations/0002_security.sql (a test compares them). */
export const STAFF_ROLES = ['OWNER', 'RESTAURANT_ADMIN', 'MANAGER', 'CASHIER', 'WAITER', 'CHEF'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

const WAITER = ['menu:read', 'tables:read', 'orders:read', 'orders:create', 'orders:edit_draft'] as const;
const CHEF = ['menu:read', 'orders:read', 'kitchen:update'] as const;
const CASHIER = ['dashboard:read', 'menu:read', 'tables:read', 'orders:read', 'billing:read', 'billing:write', 'payments:verify', 'offers:read', 'reports:read'] as const;
const MANAGER = [...CASHIER, 'menu:write', 'tables:write', 'orders:create', 'orders:edit_draft', 'kitchen:update', 'offers:write', 'staff:read'] as const;
const RESTAURANT_ADMIN = [...MANAGER, 'settings:write', 'staff:manage', 'backups:manage'] as const;
const OWNER = [...RESTAURANT_ADMIN, 'subscription:manage'] as const;

export type Permission = (typeof OWNER)[number];

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = { OWNER, RESTAURANT_ADMIN, MANAGER, CASHIER, WAITER, CHEF };

export const ROLE_LABELS: Record<StaffRole, string> = {
  OWNER: 'Owner',
  RESTAURANT_ADMIN: 'Admin',
  MANAGER: 'Manager',
  CASHIER: 'Cashier',
  WAITER: 'Waiter',
  CHEF: 'Chef',
};
