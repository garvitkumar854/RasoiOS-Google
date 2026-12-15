export enum RestaurantStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  PENDING_DELETION = 'PENDING_DELETION',
  DELETED = 'DELETED',
}

export enum StaffRole {
  OWNER = 'OWNER',
  RESTAURANT_ADMIN = 'RESTAURANT_ADMIN',
  MANAGER = 'MANAGER',
  CASHIER = 'CASHIER',
  WAITER = 'WAITER',
  CHEF = 'CHEF',
}

export enum SubscriptionStatus {
  TRIALING = 'TRIALING',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  PAST_DUE = 'PAST_DUE',
  CANCELLED = 'CANCELLED',
  SUSPENDED = 'SUSPENDED',
}

export enum BillingCycle {
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

export enum OrderSource {
  QR = 'QR',
  WAITER = 'WAITER',
}

export enum OrderStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  PREPARING = 'PREPARING',
  READY = 'READY',
  SERVED = 'SERVED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentMethod {
  CASH = 'CASH',
  UPI = 'UPI',
  CARD = 'CARD',
  SPLIT = 'SPLIT',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
}

export enum SpiceLevel {
  MILD = 'MILD',
  MEDIUM = 'MEDIUM',
  HOT = 'HOT',
  EXTRA_HOT = 'EXTRA_HOT',
}

export interface User {
  id: string;
  normalizedEmail: string;
  name: string;
  mobile: string;
  passwordHash: string;
  emailVerifiedAt: string | null;
  verificationToken: string | null;
  resetToken: string | null;
  resetTokenExpiresAt: string | null;
  isPlatformAdmin: boolean;
  createdAt: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  mobile: string;
  emailVerifiedAt: string | null;
  isPlatformAdmin: boolean;
  createdAt: string;
}

export interface TrialEligibilityRecord {
  normalizedEmailHash: string;
  trialUsedAt: string;
  firstRestaurantId: string;
  retentionUntil: string;
}

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  description: string;
  businessEmail: string;
  contactNumber: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  gstin: string;
  logoDataUrl: string;
  currency: string;
  timezone: string;
  status: RestaurantStatus;
  lastActiveAt: string;
  createdAt: string;
}

export interface Branch {
  id: string;
  restaurantId: string;
  name: string;
  isPrimary: boolean;
  address: string;
  isActive: boolean;
  createdAt: string;
}

export interface RestaurantMembership {
  id: string;
  restaurantId: string;
  userId: string;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
}

export interface RestaurantSettings {
  id: string;
  restaurantId: string;
  gstEnabled: boolean;
  cgstPercent: string;
  sgstPercent: string;
  serviceChargePercent: string;
  upiId: string;
  upiQrDataUrl: string;
  receiptHeader: string;
  receiptFooter: string;
  brandAccentHex: string;
  requireGuestPhone: boolean;
  customerMenuNotice: string;
}

export interface PlanEntitlement {
  id: string;
  planId: string;
  featureKey: string;
  label: string;
  limitValue: number | null;
  isEnabled: boolean;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  tagline: string;
  monthlyInr: string;
  yearlyInr: string;
  trialDays: number;
  isFree: boolean;
  isActive: boolean;
  entitlements: PlanEntitlement[];
}

export interface Subscription {
  id: string;
  restaurantId: string;
  planId: string;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  trialEndsAt: string | null;
  renewsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionHistoryEntry {
  id: string;
  restaurantId: string;
  subscriptionId: string;
  event: string;
  fromStatus: SubscriptionStatus | null;
  toStatus: SubscriptionStatus;
  planName: string;
  amountInr: string;
  notes: string;
  createdAt: string;
}

export interface SaasPaymentRecord {
  id: string;
  restaurantId: string;
  subscriptionId: string;
  planName: string;
  billingCycle: BillingCycle;
  amountInr: string;
  reference: string;
  recordedByUserId: string;
  createdAt: string;
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  name: string;
  hindiName: string;
  displayOrder: number;
  isActive: boolean;
}

export interface MenuVariant {
  id: string;
  name: string;
  priceDeltaInr: string;
}

export interface MenuAddon {
  id: string;
  name: string;
  priceInr: string;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  hindiName: string;
  description: string;
  imageDataUrl: string;
  priceInr: string;
  isVeg: boolean;
  spiceLevel: SpiceLevel;
  isBestseller: boolean;
  isAvailable: boolean;
  outOfStock: boolean;
  displayOrder: number;
  variants: MenuVariant[];
  addons: MenuAddon[];
}

export interface DiningArea {
  id: string;
  restaurantId: string;
  name: string;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  diningAreaId: string;
  tableNumber: string;
  name: string;
  capacity: number;
}

export interface TableQrToken {
  id: string;
  restaurantId: string;
  tableId: string;
  token: string;
  isActive: boolean;
  createdAt: string;
  revokedAt: string | null;
}

export interface Customer {
  id: string;
  restaurantId: string;
  name: string;
  phone: string;
  visitCount: number;
  createdAt: string;
}

export interface DiscountOffer {
  id: string;
  restaurantId: string;
  code: string;
  title: string;
  discountType: 'FIXED' | 'PERCENTAGE';
  discountValue: string;
  minOrderInr: string;
  applicableCategoryId: string | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

export interface OrderItem {
  id: string;
  restaurantId: string;
  orderId: string;
  menuItemId: string;
  categoryId: string;
  itemName: string;
  quantity: number;
  unitPriceInr: string;
  variantName: string | null;
  addons: { name: string; priceInr: string }[];
  lineTotalInr: string;
  notes: string;
}

export interface OrderStatusHistoryEntry {
  id: string;
  status: OrderStatus;
  changedByUserId: string | null;
  changedAt: string;
}

export interface Order {
  id: string;
  restaurantId: string;
  branchId: string;
  tableId: string;
  tableLabel: string;
  orderNumber: string;
  idempotencyKey: string;
  source: OrderSource;
  status: OrderStatus;
  guestName: string;
  guestPhone: string;
  notes: string;
  items: OrderItem[];
  statusHistory: OrderStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Bill {
  id: string;
  restaurantId: string;
  orderId: string;
  billNumber: string;
  offerCode: string | null;
  subtotalInr: string;
  discountInr: string;
  taxableAmountInr: string;
  serviceChargeInr: string;
  cgstPercent: string;
  sgstPercent: string;
  cgstInr: string;
  sgstInr: string;
  totalPayableInr: string;
  paidAmountInr: string;
  paymentStatus: PaymentStatus;
  customerMarkedUpiPaidAt: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  restaurantId: string;
  billId: string;
  method: PaymentMethod;
  amountInr: string;
  referenceId: string;
  status: PaymentStatus;
  verifiedByUserId: string | null;
  notes: string;
  createdAt: string;
}

export interface BackupJob {
  id: string;
  restaurantId: string;
  version: string;
  checksum: string;
  recordCount: number;
  kind: 'MANUAL' | 'PRE_RESTORE_SNAPSHOT';
  createdByUserId: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  restaurantId: string | null;
  actorUserId: string;
  actorScope: 'TENANT' | 'SUPER_ADMIN' | 'SYSTEM';
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SupportRequest {
  id: string;
  restaurantId: string | null;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  restaurantId: string;
  title: string;
  message: string;
  category: 'BILLING' | 'INACTIVITY' | 'SYSTEM' | 'SUPPORT';
  isRead: boolean;
  createdAt: string;
}
