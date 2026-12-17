import { StaffRole } from './types.js';

export type TenantPermission =
  | 'dashboard:read'
  | 'settings:write'
  | 'menu:read'
  | 'menu:write'
  | 'tables:read'
  | 'tables:write'
  | 'orders:read'
  | 'orders:create'
  | 'orders:edit_draft'
  | 'kitchen:update'
  | 'billing:read'
  | 'billing:write'
  | 'payments:verify'
  | 'offers:read'
  | 'offers:write'
  | 'staff:read'
  | 'staff:manage'
  | 'reports:read'
  | 'backups:manage'
  | 'subscription:manage';

const ROLE_PERMISSIONS: Record<StaffRole, TenantPermission[]> = {
  [StaffRole.OWNER]: [
    'dashboard:read',
    'settings:write',
    'menu:read',
    'menu:write',
    'tables:read',
    'tables:write',
    'orders:read',
    'orders:create',
    'orders:edit_draft',
    'kitchen:update',
    'billing:read',
    'billing:write',
    'payments:verify',
    'offers:read',
    'offers:write',
    'staff:read',
    'staff:manage',
    'reports:read',
    'backups:manage',
    'subscription:manage',
  ],
  [StaffRole.RESTAURANT_ADMIN]: [
    'dashboard:read',
    'settings:write',
    'menu:read',
    'menu:write',
    'tables:read',
    'tables:write',
    'orders:read',
    'orders:create',
    'orders:edit_draft',
    'kitchen:update',
    'billing:read',
    'billing:write',
    'payments:verify',
    'offers:read',
    'offers:write',
    'staff:read',
    'staff:manage',
    'reports:read',
    'backups:manage',
  ],
  [StaffRole.MANAGER]: [
    'dashboard:read',
    'menu:read',
    'menu:write',
    'tables:read',
    'tables:write',
    'orders:read',
    'orders:create',
    'orders:edit_draft',
    'kitchen:update',
    'billing:read',
    'billing:write',
    'payments:verify',
    'offers:read',
    'offers:write',
    'staff:read',
    'reports:read',
  ],
  [StaffRole.CASHIER]: [
    'dashboard:read',
    'menu:read',
    'tables:read',
    'orders:read',
    'billing:read',
    'billing:write',
    'payments:verify',
    'offers:read',
    'reports:read',
  ],
  [StaffRole.WAITER]: [
    'menu:read',
    'tables:read',
    'orders:read',
    'orders:create',
    'orders:edit_draft',
  ],
  [StaffRole.CHEF]: [
    'menu:read',
    'orders:read',
    'kitchen:update',
  ],
};

export function hasPermission(role: StaffRole, permission: TenantPermission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getPermissionsForRole(role: StaffRole): TenantPermission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}
