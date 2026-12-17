import { BarChart3, Bell, ChefHat, CreditCard, DatabaseBackup, Grid2x2, LayoutDashboard, LucideIcon, Percent, ReceiptText, Settings, ShoppingBag, SquarePen, UsersRound, UserRoundCog, UtensilsCrossed } from 'lucide-react';
import type { Permission } from '../../../shared/rbac';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  need: Permission;
  group: 'Service' | 'Menu' | 'Money' | 'Manage';
  /** Extra words that find this page in search. */
  words?: string;
}

export const NAV: NavItem[] = [
  { to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, need: 'dashboard:read', group: 'Service', words: 'home today sales' },
  { to: 'orders', label: 'Orders', icon: ShoppingBag, need: 'orders:read', group: 'Service', words: 'history live' },
  { to: 'new-order', label: 'Take order', icon: SquarePen, need: 'orders:create', group: 'Service', words: 'pos waiter new' },
  { to: 'kitchen', label: 'Kitchen', icon: ChefHat, need: 'kitchen:update', group: 'Service', words: 'kds cook' },
  { to: 'tables', label: 'Tables', icon: Grid2x2, need: 'tables:read', group: 'Service', words: 'qr code print area floor' },
  { to: 'menu', label: 'Menu', icon: UtensilsCrossed, need: 'menu:write', group: 'Menu', words: 'food items category photo price sold out' },
  { to: 'offers', label: 'Offers', icon: Percent, need: 'offers:read', group: 'Menu', words: 'discount coupon code' },
  { to: 'billing', label: 'Billing', icon: ReceiptText, need: 'billing:read', group: 'Money', words: 'invoice payment receipt upi cash' },
  { to: 'reports', label: 'Reports', icon: BarChart3, need: 'reports:read', group: 'Money', words: 'gst sales export csv' },
  { to: 'customers', label: 'Customers', icon: UsersRound, need: 'billing:read', group: 'Money', words: 'guests phone visits' },
  { to: 'staff', label: 'Staff', icon: UserRoundCog, need: 'staff:read', group: 'Manage', words: 'team waiter chef password role' },
  { to: 'settings', label: 'Settings', icon: Settings, need: 'settings:write', group: 'Manage', words: 'gst upi logo hours receipt qr address' },
  { to: 'backups', label: 'Backups', icon: DatabaseBackup, need: 'backups:manage', group: 'Manage', words: 'restore download' },
  { to: 'subscription', label: 'Subscription', icon: CreditCard, need: 'subscription:manage', group: 'Manage', words: 'plan trial upgrade' },
  { to: 'notifications', label: 'Notifications', icon: Bell, need: 'dashboard:read', group: 'Manage', words: 'messages alerts' },
];

/** The four shortcuts at the bottom of the phone screen, in order of preference. */
export const PHONE_TABS = ['dashboard', 'orders', 'new-order', 'kitchen', 'billing', 'tables', 'menu'];
