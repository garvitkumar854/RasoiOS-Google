import type { Totals } from './money.js';
import type { Feature } from './plans.js';
import type { Permission, StaffRole } from './rbac.js';

/** Row shapes as they come from the database. Names match supabase/migrations/0001_schema.sql. */

export type FoodType = 'VEG' | 'EGG' | 'NON_VEG';
export type SpiceLevel = 'MILD' | 'MEDIUM' | 'HOT' | 'EXTRA_HOT';
export type OrderStatus = 'PENDING' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';
export type BillStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'VOID';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD';
export type BillingCycle = 'MONTHLY' | 'YEARLY';
export type SubscriptionState = 'TRIALING' | 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'CANCELLED';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  avatar_path: string | null;
  status: 'PENDING' | 'ACTIVE' | 'DISABLED';
  must_change_password: boolean;
  created_at: string;
}

export interface Workspace {
  restaurant_id: string;
  name: string;
  slug: string;
  logo_path: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  timezone: string;
  role: StaffRole;
  permissions: Permission[];
  subscription: {
    state: SubscriptionState;
    ends_at: string | null;
    plan_id: string;
    plan_name: string;
    is_free: boolean;
    features: Feature[];
    max_tables: number | null;
    max_staff: number | null;
    max_menu_items: number | null;
    requested_plan_id: string | null;
  };
}

export interface Me {
  profile: Profile;
  is_admin: boolean;
  trial_available: boolean;
  workspaces: Workspace[];
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  tagline: string;
  monthly_price: number;
  yearly_price: number;
  trial_days: number;
  max_tables: number | null;
  max_staff: number | null;
  max_menu_items: number | null;
  features: Feature[];
  badge: string;
  is_free: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  description: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  gstin: string;
  logo_path: string | null;
  timezone: string;
}

export interface RestaurantSettings {
  restaurant_id: string;
  gst_enabled: boolean;
  cgst_percent: number;
  sgst_percent: number;
  service_charge_percent: number;
  upi_id: string;
  upi_qr_path: string | null;
  receipt_header: string;
  receipt_footer: string;
  receipt_width: 58 | 80;
  brand_color: string;
  require_guest_phone: boolean;
  menu_notice: string;
  qr_ordering_enabled: boolean;
  opening_hours: Record<string, [string, string]>;
  waiter_call_enabled: boolean;
  qr_design: QrDesign;
}

/** Saved choices for printed table cards. Every field is optional. */
export interface QrDesign {
  template?: string;
  headline?: string;
  note?: string;
  color?: string;
  show_logo?: boolean;
  wifi_name?: string;
  wifi_password?: string;
}

export type CallKind = 'WAITER' | 'BILL' | 'WATER' | 'CUTLERY';

export interface ServiceCall {
  id: string;
  restaurant_id: string;
  table_id: string;
  table_label: string;
  kind: CallKind;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'DONE';
  repeats: number;
  created_at: string;
  updated_at: string;
  answered_at: string | null;
  closed_at: string | null;
}

export type GuestCall = Pick<ServiceCall, 'id' | 'kind' | 'status' | 'created_at'>;

export interface Category {
  id: string;
  restaurant_id: string;
  name: string;
  name_hi: string;
  sort_order: number;
  is_active: boolean;
}

export interface Variant {
  id: string;
  name: string;
  price_delta: number;
}

export interface Addon {
  id: string;
  name: string;
  price: number;
}

export interface MenuItem {
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  name_hi: string;
  description: string;
  image_path: string | null;
  price: number;
  food_type: FoodType;
  spice_level: SpiceLevel;
  tags: string[];
  is_bestseller: boolean;
  is_available: boolean;
  in_stock: boolean;
  sort_order: number;
  variants: Variant[];
  addons: Addon[];
}

export interface DiningArea {
  id: string;
  name: string;
  sort_order: number;
}

export interface DiningTable {
  id: string;
  restaurant_id: string;
  area_id: string;
  number: string;
  name: string;
  capacity: number;
  qr_token: string;
  qr_enabled: boolean;
}

export interface Offer {
  id: string;
  code: string;
  title: string;
  discount_type: 'FIXED' | 'PERCENTAGE';
  discount_value: number;
  min_order: number;
  category_id: string | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  visit_count: number;
  last_visit_at: string;
}

export interface OrderLine {
  menu_item_id: string;
  category_id: string;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit_price: number;
  variant: string | null;
  addons: { name: string; price: number }[];
  total: number;
  notes: string;
}

export interface Bill extends Totals {
  id: string;
  restaurant_id: string;
  order_id: string | null;
  order_number: string;
  table_label: string;
  bill_number: string;
  offer_code: string | null;
  cgst_percent: number;
  sgst_percent: number;
  paid: number;
  status: BillStatus;
  upi_claimed_at: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface Order {
  id: string;
  restaurant_id: string;
  table_id: string | null;
  table_label: string;
  order_number: string;
  source: 'QR' | 'WAITER';
  status: OrderStatus;
  guest_name: string;
  guest_phone: string;
  notes: string;
  items: OrderLine[];
  subtotal: number;
  history: { status: OrderStatus; at: string; by: string | null }[];
  cancel_reason: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  bill: Bill | null;
}

export interface Payment {
  id: string;
  bill_id: string;
  method: PaymentMethod;
  amount: number;
  reference: string;
  note: string;
  created_at: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export interface StaffMember {
  id: string;
  user_id: string;
  role: StaffRole;
  is_active: boolean;
  full_name: string;
  email: string;
  phone: string;
  avatar_path: string | null;
}

export interface Backup {
  id: string;
  kind: 'MANUAL' | 'AUTO' | 'PRE_RESTORE' | 'ARCHIVE';
  path: string;
  size_bytes: number;
  record_count: number;
  created_at: string;
}

export interface PlatformSettings {
  support_email: string;
  support_phone: string;
  payment_instructions: string;
  grace_days: number;
  inactivity_days: number;
  archive_after_days: number;
}

// -------------------------------------------------- results of SQL functions

export interface PublicMenu {
  restaurant: Pick<Restaurant, 'name' | 'slug' | 'description' | 'city' | 'logo_path'> & { brand_color: string | null; menu_notice: string };
  categories: Pick<Category, 'id' | 'name' | 'name_hi'>[];
  items: Omit<MenuItem, 'restaurant_id' | 'is_available' | 'sort_order'>[];
}

export interface QrTable {
  table_number: string;
  table_name: string;
  require_guest_phone: boolean;
  gst_enabled: boolean;
  cgst_percent: number;
  sgst_percent: number;
  service_charge_percent: number;
  accepting_orders: boolean;
  can_call: boolean;
  /** False on plans without the branding feature, which show "Powered by RasoiOS". */
  branded: boolean;
  calls: GuestCall[];
}

export interface GuestOrder {
  id: string;
  order_number: string;
  status: OrderStatus;
  items: OrderLine[];
  created_at: string;
  totals: Omit<Totals, 'taxable'>;
  payment_status: BillStatus;
  amount_due: number | null;
  upi_claimed: boolean;
  upi_id: string;
  upi_qr_path: string | null;
}

export interface SalesTotals {
  orders: number;
  cancelled: number;
  bills: number;
  revenue: number;
  taxable: number;
  discount: number;
  service_charge: number;
  cgst: number;
  sgst: number;
  cash: number;
  upi: number;
  card: number;
}

export interface Report {
  days: ({ day: string } & Omit<SalesTotals, 'cancelled'>)[];
  totals: SalesTotals;
  previous: SalesTotals;
  hours: Record<string, number>;
  top_items: { name: string; quantity: number; revenue: number }[];
}

export interface Dashboard {
  day: string;
  today: SalesTotals;
  yesterday_so_far: number;
  last_week_so_far: number;
  open_orders: number;
  unpaid_count: number;
  unpaid_amount: number;
  upi_to_verify: number;
  tables_total: number;
  tables_busy: number;
  sold_out: number;
  setup: Record<'menu' | 'tables' | 'upi' | 'staff' | 'logo', boolean>;
}

export interface AdminRestaurant {
  id: string;
  name: string;
  slug: string;
  city: string;
  email: string;
  phone: string;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: string;
  last_active_at: string;
  plan_id: string;
  plan_name: string;
  is_free: boolean;
  state: SubscriptionState;
  billing_cycle: BillingCycle;
  ends_at: string | null;
  requested_plan_id: string | null;
  requested_cycle: BillingCycle | null;
  requested_at: string | null;
  staff: number;
  tables: number;
  owner: { id: string; full_name: string; email: string } | null;
}

export interface AdminOverview {
  restaurants: AdminRestaurant[];
  pending_users: Pick<Profile, 'id' | 'full_name' | 'email' | 'phone' | 'created_at'>[];
  mrr: number;
  collected_30d: number;
  open_support: number;
  database_bytes: number;
  storage_bytes: number;
  last_job_run: string | null;
}
