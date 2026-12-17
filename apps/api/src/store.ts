import {
  AuditLog,
  BackupJob,
  Bill,
  BillingCycle,
  Branch,
  Customer,
  DiningArea,
  DiscountOffer,
  MenuCategory,
  MenuItem,
  NotificationRecord,
  Order,
  OrderSource,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantMembership,
  RestaurantSettings,
  RestaurantStatus,
  RestaurantTable,
  SaasPaymentRecord,
  SpiceLevel,
  StaffRole,
  Subscription,
  SubscriptionHistoryEntry,
  SubscriptionPlan,
  SubscriptionStatus,
  SupportRequest,
  TableQrToken,
  TrialEligibilityRecord,
  User,
} from '../../../packages/shared/src/types.js';
import { generateId, generateOpaqueToken, hashPassword, sha256Hex } from './crypto.js';
import {
  BlobStore,
  FileBlobStore,
  FileStateBackend,
  MemoryBlobStore,
  StateBackend,
  SupabaseBlobStore,
  SupabaseStateBackend,
} from './persistence.js';
import { getSupabaseConfig, isServerless } from './supabase.js';

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  activeRestaurantId: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface PlatformSettings {
  platformName: string;
  defaultTrialDays: number;
  inactivityReminderDays: number;
  allowFreePlan: boolean;
  supportEmail: string;
}

export interface StoreState {
  users: User[];
  sessions: SessionRecord[];
  trialEligibility: TrialEligibilityRecord[];
  restaurants: Restaurant[];
  branches: Branch[];
  memberships: RestaurantMembership[];
  settings: RestaurantSettings[];
  plans: SubscriptionPlan[];
  subscriptions: Subscription[];
  subscriptionHistory: SubscriptionHistoryEntry[];
  saasPayments: SaasPaymentRecord[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  diningAreas: DiningArea[];
  tables: RestaurantTable[];
  qrTokens: TableQrToken[];
  customers: Customer[];
  offers: DiscountOffer[];
  orders: Order[];
  bills: Bill[];
  payments: Payment[];
  backupJobs: BackupJob[];
  /** @deprecated backups now live in Supabase Storage / local files. Only read once to migrate old data. */
  backupBlobs?: Record<string, string>;
  auditLogs: AuditLog[];
  supportRequests: SupportRequest[];
  notifications: NotificationRecord[];
  platformSettings: PlatformSettings;
  superAdminClaimedHash: string | null;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86400_000).toISOString();
}

function createInitialSeedState(): StoreState {
  const now = new Date().toISOString();
  const isDev = process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_SEED === 'true';

  const starterPlanId = 'plan-starter-01';
  const growthPlanId = 'plan-growth-02';
  const enterprisePlanId = 'plan-enterprise-03';
  const freePlanId = 'plan-free-00';

  const plans: SubscriptionPlan[] = [
    {
      id: freePlanId,
      code: 'FREE_BASIC',
      name: 'Community Free',
      tagline: 'For micro cafes evaluating digital menus',
      monthlyInr: '0.00',
      yearlyInr: '0.00',
      trialDays: 0,
      isFree: true,
      isActive: true,
      entitlements: [
        { id: 'ent-f1', planId: freePlanId, featureKey: 'max_tables', label: 'Up to 6 Tables', limitValue: 6, isEnabled: true },
        { id: 'ent-f2', planId: freePlanId, featureKey: 'max_staff', label: 'Up to 3 Staff Accounts', limitValue: 3, isEnabled: true },
        { id: 'ent-f3', planId: freePlanId, featureKey: 'kds_realtime', label: 'Kitchen Display System', limitValue: null, isEnabled: false },
        { id: 'ent-f4', planId: freePlanId, featureKey: 'self_backups', label: 'Self-Service Backups', limitValue: null, isEnabled: true },
      ],
    },
    {
      id: starterPlanId,
      code: 'STARTER',
      name: 'Starter Dining',
      tagline: 'For growing single-outlet dine-in restaurants',
      monthlyInr: '1499.00',
      yearlyInr: '14990.00',
      trialDays: 14,
      isFree: false,
      isActive: true,
      entitlements: [
        { id: 'ent-s1', planId: starterPlanId, featureKey: 'max_tables', label: 'Up to 25 Tables', limitValue: 25, isEnabled: true },
        { id: 'ent-s2', planId: starterPlanId, featureKey: 'max_staff', label: 'Up to 12 Staff Accounts', limitValue: 12, isEnabled: true },
        { id: 'ent-s3', planId: starterPlanId, featureKey: 'kds_realtime', label: 'Kitchen Display System', limitValue: null, isEnabled: true },
        { id: 'ent-s4', planId: starterPlanId, featureKey: 'self_backups', label: 'Self-Service Backups', limitValue: null, isEnabled: true },
      ],
    },
    {
      id: growthPlanId,
      code: 'GROWTH',
      name: 'Growth Hospitality',
      tagline: 'For high-volume multi-floor dining rooms',
      monthlyInr: '2999.00',
      yearlyInr: '29990.00',
      trialDays: 14,
      isFree: false,
      isActive: true,
      entitlements: [
        { id: 'ent-g1', planId: growthPlanId, featureKey: 'max_tables', label: 'Up to 80 Tables', limitValue: 80, isEnabled: true },
        { id: 'ent-g2', planId: growthPlanId, featureKey: 'max_staff', label: 'Up to 40 Staff Accounts', limitValue: 40, isEnabled: true },
        { id: 'ent-g3', planId: growthPlanId, featureKey: 'kds_realtime', label: 'Kitchen Display System', limitValue: null, isEnabled: true },
        { id: 'ent-g4', planId: growthPlanId, featureKey: 'self_backups', label: 'Self-Service Backups', limitValue: null, isEnabled: true },
      ],
    },
    {
      id: enterprisePlanId,
      code: 'ENTERPRISE',
      name: 'Flagship Pro',
      tagline: 'For large hospitality groups & high-cover venues',
      monthlyInr: '5499.00',
      yearlyInr: '54990.00',
      trialDays: 14,
      isFree: false,
      isActive: true,
      entitlements: [
        { id: 'ent-e1', planId: enterprisePlanId, featureKey: 'max_tables', label: 'Unlimited Tables', limitValue: 500, isEnabled: true },
        { id: 'ent-e2', planId: enterprisePlanId, featureKey: 'max_staff', label: 'Unlimited Staff Accounts', limitValue: 250, isEnabled: true },
        { id: 'ent-e3', planId: enterprisePlanId, featureKey: 'kds_realtime', label: 'Kitchen Display System', limitValue: null, isEnabled: true },
        { id: 'ent-e4', planId: enterprisePlanId, featureKey: 'self_backups', label: 'Self-Service Backups', limitValue: null, isEnabled: true },
      ],
    },
  ];

  const baseState: StoreState = {
    users: [],
    sessions: [],
    trialEligibility: [],
    restaurants: [],
    branches: [],
    memberships: [],
    settings: [],
    plans,
    subscriptions: [],
    subscriptionHistory: [],
    saasPayments: [],
    categories: [],
    menuItems: [],
    diningAreas: [],
    tables: [],
    qrTokens: [],
    customers: [],
    offers: [],
    orders: [],
    bills: [],
    payments: [],
    backupJobs: [],
    auditLogs: [],
    supportRequests: [],
    notifications: [],
    platformSettings: {
      platformName: 'RasoiOS',
      defaultTrialDays: 14,
      inactivityReminderDays: 21,
      allowFreePlan: true,
      supportEmail: 'support@rasoios.in',
    },
    superAdminClaimedHash: null,
  };

  if (!isDev) {
    return baseState;
  }

  // Explicitly isolated development seed restaurants (Restaurant A & Restaurant B) for immediate testing
  const demoPasswordHash = hashPassword('DemoPass@2026');
  const ownerAId = 'user-owner-a';
  const waiterAId = 'user-waiter-a';
  const chefAId = 'user-chef-a';
  const ownerBId = 'user-owner-b';

  baseState.users.push(
    {
      id: ownerAId,
      normalizedEmail: 'owner@spicecourtyard.in',
      name: 'Aarav Mehta',
      mobile: '+91 98201 11223',
      passwordHash: demoPasswordHash,
      emailVerifiedAt: now,
      verificationToken: null,
      resetToken: null,
      resetTokenExpiresAt: null,
      isPlatformAdmin: false,
      createdAt: now,
    },
    {
      id: waiterAId,
      normalizedEmail: 'waiter@spicecourtyard.in',
      name: 'Rohan Nair',
      mobile: '+91 98201 44556',
      passwordHash: demoPasswordHash,
      emailVerifiedAt: now,
      verificationToken: null,
      resetToken: null,
      resetTokenExpiresAt: null,
      isPlatformAdmin: false,
      createdAt: now,
    },
    {
      id: chefAId,
      normalizedEmail: 'chef@spicecourtyard.in',
      name: 'Vikram Singh',
      mobile: '+91 98201 77889',
      passwordHash: demoPasswordHash,
      emailVerifiedAt: now,
      verificationToken: null,
      resetToken: null,
      resetTokenExpiresAt: null,
      isPlatformAdmin: false,
      createdAt: now,
    },
    {
      id: ownerBId,
      normalizedEmail: 'owner@dakshincoastal.in',
      name: 'Kavya Iyer',
      mobile: '+91 98401 33221',
      passwordHash: demoPasswordHash,
      emailVerifiedAt: now,
      verificationToken: null,
      resetToken: null,
      resetTokenExpiresAt: null,
      isPlatformAdmin: false,
      createdAt: now,
    }
  );

  const restAId = 'rest-spice-courtyard';
  const restBId = 'rest-dakshin-coastal';

  baseState.restaurants.push(
    {
      id: restAId,
      slug: 'spice-courtyard',
      name: 'Spice Courtyard',
      description: 'Modern North Indian dining room & tandoor kitchen in Bandra West.',
      businessEmail: 'hello@spicecourtyard.in',
      contactNumber: '+91 22 2640 8811',
      address: '14 Chapel Road, Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400050',
      country: 'India',
      gstin: '27AABCS1429B1Z5',
      logoDataUrl: '',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      status: RestaurantStatus.ACTIVE,
      lastActiveAt: now,
      createdAt: now,
    },
    {
      id: restBId,
      slug: 'dakshin-coastal',
      name: 'Dakshin Coastal',
      description: 'Heritage South Indian coastal kitchen & filter coffee bar.',
      businessEmail: 'care@dakshincoastal.in',
      contactNumber: '+91 80 4123 9900',
      address: '82 Indiranagar 100ft Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560038',
      country: 'India',
      gstin: '29AABCD8821K1Z9',
      logoDataUrl: '',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      status: RestaurantStatus.ACTIVE,
      lastActiveAt: now,
      createdAt: now,
    }
  );

  baseState.trialEligibility.push(
    {
      normalizedEmailHash: sha256Hex('owner@spicecourtyard.in'),
      trialUsedAt: now,
      firstRestaurantId: restAId,
      retentionUntil: addDaysIso(365),
    },
    {
      normalizedEmailHash: sha256Hex('owner@dakshincoastal.in'),
      trialUsedAt: now,
      firstRestaurantId: restBId,
      retentionUntil: addDaysIso(365),
    }
  );

  baseState.branches.push(
    {
      id: 'branch-a-main',
      restaurantId: restAId,
      name: 'Bandra West Flagship',
      isPrimary: true,
      address: '14 Chapel Road, Bandra West, Mumbai',
      isActive: true,
      createdAt: now,
    },
    {
      id: 'branch-b-main',
      restaurantId: restBId,
      name: 'Indiranagar Main',
      isPrimary: true,
      address: '82 Indiranagar 100ft Road, Bengaluru',
      isActive: true,
      createdAt: now,
    }
  );

  baseState.memberships.push(
    { id: 'mem-a1', restaurantId: restAId, userId: ownerAId, role: StaffRole.OWNER, isActive: true, createdAt: now },
    { id: 'mem-a2', restaurantId: restAId, userId: waiterAId, role: StaffRole.WAITER, isActive: true, createdAt: now },
    { id: 'mem-a3', restaurantId: restAId, userId: chefAId, role: StaffRole.CHEF, isActive: true, createdAt: now },
    { id: 'mem-b1', restaurantId: restBId, userId: ownerBId, role: StaffRole.OWNER, isActive: true, createdAt: now }
  );

  baseState.settings.push(
    {
      id: 'set-a',
      restaurantId: restAId,
      gstEnabled: true,
      cgstPercent: '2.50',
      sgstPercent: '2.50',
      serviceChargePercent: '5.00',
      upiId: 'spicecourtyard@okaxis',
      upiQrDataUrl: '',
      receiptHeader: 'Spice Courtyard Hospitality Pvt Ltd',
      receiptFooter: 'Thank you for dining with us! All prices in INR.',
      brandAccentHex: '#C2410C',
      requireGuestPhone: false,
      customerMenuNotice: 'Jain preparation available on request in item notes.',
    },
    {
      id: 'set-b',
      restaurantId: restBId,
      gstEnabled: true,
      cgstPercent: '2.50',
      sgstPercent: '2.50',
      serviceChargePercent: '0.00',
      upiId: 'dakshincoastal@icici',
      upiQrDataUrl: '',
      receiptHeader: 'Dakshin Coastal Kitchen',
      receiptFooter: 'Visit again for fresh coastal specials.',
      brandAccentHex: '#B45309',
      requireGuestPhone: true,
      customerMenuNotice: 'Filter coffee brewed fresh per order.',
    }
  );

  baseState.subscriptions.push(
    {
      id: 'sub-a',
      restaurantId: restAId,
      planId: growthPlanId,
      status: SubscriptionStatus.ACTIVE,
      billingCycle: BillingCycle.MONTHLY,
      trialEndsAt: null,
      renewsAt: addDaysIso(24),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sub-b',
      restaurantId: restBId,
      planId: starterPlanId,
      status: SubscriptionStatus.TRIALING,
      billingCycle: BillingCycle.MONTHLY,
      trialEndsAt: addDaysIso(11),
      renewsAt: addDaysIso(11),
      createdAt: now,
      updatedAt: now,
    }
  );

  baseState.saasPayments.push({
    id: 'saas-pay-1',
    restaurantId: restAId,
    subscriptionId: 'sub-a',
    planName: 'Growth Hospitality',
    billingCycle: BillingCycle.MONTHLY,
    amountInr: '2999.00',
    reference: 'NEFT-2026-88412',
    recordedByUserId: 'system-seed',
    createdAt: now,
  });

  // Categories & Menu Items for Restaurant A
  const catA1 = 'cat-a-starters';
  const catA2 = 'cat-a-mains';
  const catA3 = 'cat-a-breads';
  const catB1 = 'cat-b-tiffin';

  baseState.categories.push(
    { id: catA1, restaurantId: restAId, name: 'Tandoor Starters', hindiName: 'तंदूर स्टार्टर्स', displayOrder: 1, isActive: true },
    { id: catA2, restaurantId: restAId, name: 'Signature Curries', hindiName: 'स्पेशल करी', displayOrder: 2, isActive: true },
    { id: catA3, restaurantId: restAId, name: 'Artisanal Breads', hindiName: 'रोटी और नान', displayOrder: 3, isActive: true },
    { id: catB1, restaurantId: restBId, name: 'Coastal Signatures', hindiName: 'तटीय व्यंजन', displayOrder: 1, isActive: true }
  );

  baseState.menuItems.push(
    {
      id: 'item-a1',
      restaurantId: restAId,
      categoryId: catA1,
      name: 'Charcoal Paneer Tikka',
      hindiName: 'चारकोल पनीर टिक्का',
      description: 'Cottage cheese marinated in smoked hung curd, Kashmiri chilli, and ajwain.',
      imageDataUrl: '',
      priceInr: '380.00',
      isVeg: true,
      spiceLevel: SpiceLevel.MEDIUM,
      isBestseller: true,
      isAvailable: true,
      outOfStock: false,
      displayOrder: 1,
      variants: [
        { id: 'v-a1-reg', name: 'Half (4 pcs)', priceDeltaInr: '0.00' },
        { id: 'v-a1-lg', name: 'Full (8 pcs)', priceDeltaInr: '240.00' },
      ],
      addons: [
        { id: 'ad-a1-mint', name: 'Extra Mint Chutney', priceInr: '40.00' },
        { id: 'ad-a1-onion', name: 'Masala Laccha Onion', priceInr: '50.00' },
      ],
    },
    {
      id: 'item-a2',
      restaurantId: restAId,
      categoryId: catA2,
      name: 'Old Delhi Butter Chicken',
      hindiName: 'पुरानी दिल्ली बटर चिकन',
      description: 'Tandoor-roasted chicken simmered in slow-cooked tomato fenugreek gravy.',
      imageDataUrl: '',
      priceInr: '520.00',
      isVeg: false,
      spiceLevel: SpiceLevel.MILD,
      isBestseller: true,
      isAvailable: true,
      outOfStock: false,
      displayOrder: 2,
      variants: [
        { id: 'v-a2-boneless', name: 'Boneless', priceDeltaInr: '60.00' },
        { id: 'v-a2-bone', name: 'With Bone', priceDeltaInr: '0.00' },
      ],
      addons: [{ id: 'ad-a2-butter', name: 'White Butter Dollop', priceInr: '45.00' }],
    },
    {
      id: 'item-a3',
      restaurantId: restAId,
      categoryId: catA2,
      name: '24-Hour Dal Courtyard',
      hindiName: 'दाल कोर्टयार्ड',
      description: 'Whole black urad simmered overnight on embers with ginger and cream.',
      imageDataUrl: '',
      priceInr: '410.00',
      isVeg: true,
      spiceLevel: SpiceLevel.MILD,
      isBestseller: false,
      isAvailable: true,
      outOfStock: false,
      displayOrder: 3,
      variants: [],
      addons: [{ id: 'ad-a3-ghee', name: 'Desi Ghee Tadka', priceInr: '60.00' }],
    },
    {
      id: 'item-a4',
      restaurantId: restAId,
      categoryId: catA3,
      name: 'Garlic Butter Naan',
      hindiName: 'लहसुन बटर नान',
      description: 'Crisp clay-oven flatbread brushed with roasted garlic butter.',
      imageDataUrl: '',
      priceInr: '95.00',
      isVeg: true,
      spiceLevel: SpiceLevel.MILD,
      isBestseller: true,
      isAvailable: true,
      outOfStock: false,
      displayOrder: 4,
      variants: [],
      addons: [],
    },
    {
      id: 'item-b1',
      restaurantId: restBId,
      categoryId: catB1,
      name: 'Kundapur Ghee Roast',
      hindiName: 'कुंदापुर घी रोस्ट',
      description: 'Secret Restaurant B coastal specialty roasted in clarified butter and Byadagi chillies.',
      imageDataUrl: '',
      priceInr: '490.00',
      isVeg: false,
      spiceLevel: SpiceLevel.HOT,
      isBestseller: true,
      isAvailable: true,
      outOfStock: false,
      displayOrder: 1,
      variants: [],
      addons: [],
    }
  );

  baseState.diningAreas.push(
    { id: 'area-a1', restaurantId: restAId, name: 'Main Courtyard' },
    { id: 'area-a2', restaurantId: restAId, name: 'Terrace Lounge' },
    { id: 'area-b1', restaurantId: restBId, name: 'Verandah Hall' }
  );

  baseState.tables.push(
    { id: 'tbl-a1', restaurantId: restAId, diningAreaId: 'area-a1', tableNumber: 'T-01', name: 'Courtyard Window 1', capacity: 4 },
    { id: 'tbl-a2', restaurantId: restAId, diningAreaId: 'area-a1', tableNumber: 'T-02', name: 'Courtyard Center 2', capacity: 6 },
    { id: 'tbl-a3', restaurantId: restAId, diningAreaId: 'area-a2', tableNumber: 'TR-1', name: 'Terrace Cabana', capacity: 4 },
    { id: 'tbl-b1', restaurantId: restBId, diningAreaId: 'area-b1', tableNumber: 'V-01', name: 'Verandah Booth 1', capacity: 4 }
  );

  baseState.qrTokens.push(
    { id: 'qr-a1', restaurantId: restAId, tableId: 'tbl-a1', token: 'sc-t01-live-token-8821', isActive: true, createdAt: now, revokedAt: null },
    { id: 'qr-a2', restaurantId: restAId, tableId: 'tbl-a2', token: 'sc-t02-live-token-9943', isActive: true, createdAt: now, revokedAt: null },
    { id: 'qr-a3', restaurantId: restAId, tableId: 'tbl-a3', token: 'sc-tr1-live-token-5510', isActive: true, createdAt: now, revokedAt: null },
    { id: 'qr-b1', restaurantId: restBId, tableId: 'tbl-b1', token: 'dc-v01-live-token-7712', isActive: true, createdAt: now, revokedAt: null }
  );

  baseState.offers.push({
    id: 'offer-a1',
    restaurantId: restAId,
    code: 'WELCOME10',
    title: '10% Off Courtyard Dining',
    discountType: 'PERCENTAGE',
    discountValue: '10.00',
    minOrderInr: '500.00',
    applicableCategoryId: null,
    startsAt: new Date(Date.now() - 86400_000).toISOString(),
    endsAt: addDaysIso(60),
    isActive: true,
  });

  // Seed one active kitchen order and one settled order for Restaurant A so dashboard/KDS/reports have real database records
  const order1Id = 'ord-a1';
  const order2Id = 'ord-a2';
  baseState.orders.push(
    {
      id: order1Id,
      restaurantId: restAId,
      branchId: 'branch-a-main',
      tableId: 'tbl-a1',
      tableLabel: 'T-01 · Courtyard Window 1',
      orderNumber: 'SC-1001',
      idempotencyKey: 'seed-ord-a1',
      source: OrderSource.QR,
      status: OrderStatus.PREPARING,
      guestName: 'Meera Kapoor',
      guestPhone: '+91 98111 22334',
      notes: 'Less spicy for paneer tikka',
      items: [
        {
          id: 'oi-a1',
          restaurantId: restAId,
          orderId: order1Id,
          menuItemId: 'item-a1',
          categoryId: catA1,
          itemName: 'Charcoal Paneer Tikka',
          quantity: 1,
          unitPriceInr: '420.00',
          variantName: 'Half (4 pcs)',
          addons: [{ name: 'Extra Mint Chutney', priceInr: '40.00' }],
          lineTotalInr: '420.00',
          notes: 'Less spicy',
        },
        {
          id: 'oi-a2',
          restaurantId: restAId,
          orderId: order1Id,
          menuItemId: 'item-a4',
          categoryId: catA3,
          itemName: 'Garlic Butter Naan',
          quantity: 3,
          unitPriceInr: '95.00',
          variantName: null,
          addons: [],
          lineTotalInr: '285.00',
          notes: '',
        },
      ],
      statusHistory: [
        { id: 'osh-1', status: OrderStatus.PENDING, changedByUserId: null, changedAt: new Date(Date.now() - 600_000).toISOString() },
        { id: 'osh-2', status: OrderStatus.PREPARING, changedByUserId: chefAId, changedAt: new Date(Date.now() - 300_000).toISOString() },
      ],
      createdAt: new Date(Date.now() - 600_000).toISOString(),
      updatedAt: new Date(Date.now() - 300_000).toISOString(),
    },
    {
      id: order2Id,
      restaurantId: restAId,
      branchId: 'branch-a-main',
      tableId: 'tbl-a2',
      tableLabel: 'T-02 · Courtyard Center 2',
      orderNumber: 'SC-1002',
      idempotencyKey: 'seed-ord-a2',
      source: OrderSource.WAITER,
      status: OrderStatus.SERVED,
      guestName: 'Siddharth Rao',
      guestPhone: '',
      notes: '',
      items: [
        {
          id: 'oi-a3',
          restaurantId: restAId,
          orderId: order2Id,
          menuItemId: 'item-a2',
          categoryId: catA2,
          itemName: 'Old Delhi Butter Chicken',
          quantity: 1,
          unitPriceInr: '580.00',
          variantName: 'Boneless',
          addons: [],
          lineTotalInr: '580.00',
          notes: '',
        },
        {
          id: 'oi-a4',
          restaurantId: restAId,
          orderId: order2Id,
          menuItemId: 'item-a3',
          categoryId: catA2,
          itemName: '24-Hour Dal Courtyard',
          quantity: 1,
          unitPriceInr: '410.00',
          variantName: null,
          addons: [],
          lineTotalInr: '410.00',
          notes: '',
        },
      ],
      statusHistory: [
        { id: 'osh-3', status: OrderStatus.PENDING, changedByUserId: waiterAId, changedAt: new Date(Date.now() - 3600_000).toISOString() },
        { id: 'osh-4', status: OrderStatus.SERVED, changedByUserId: waiterAId, changedAt: new Date(Date.now() - 1800_000).toISOString() },
      ],
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
      updatedAt: new Date(Date.now() - 1800_000).toISOString(),
    }
  );

  baseState.bills.push({
    id: 'bill-a2',
    restaurantId: restAId,
    orderId: order2Id,
    billNumber: 'INV-SC-1002',
    offerCode: null,
    subtotalInr: '990.00',
    discountInr: '0.00',
    taxableAmountInr: '990.00',
    serviceChargeInr: '49.50',
    cgstPercent: '2.50',
    sgstPercent: '2.50',
    cgstInr: '25.99',
    sgstInr: '25.99',
    totalPayableInr: '1091.48',
    paidAmountInr: '1091.48',
    paymentStatus: PaymentStatus.PAID,
    customerMarkedUpiPaidAt: null,
    createdAt: new Date(Date.now() - 1700_000).toISOString(),
  });

  baseState.payments.push({
    id: 'pay-a2',
    restaurantId: restAId,
    billId: 'bill-a2',
    method: PaymentMethod.UPI,
    amountInr: '1091.48',
    referenceId: 'UPI-634910293',
    status: PaymentStatus.PAID,
    verifiedByUserId: ownerAId,
    notes: 'Verified on counter',
    createdAt: new Date(Date.now() - 1650_000).toISOString(),
  });

  baseState.customers.push({
    id: 'cust-a1',
    restaurantId: restAId,
    name: 'Meera Kapoor',
    phone: '+91 98111 22334',
    visitCount: 1,
    createdAt: now,
  });

  baseState.auditLogs.push({
    id: generateId(),
    restaurantId: restAId,
    actorUserId: ownerAId,
    actorScope: 'TENANT',
    action: 'WORKSPACE_SEEDED',
    targetType: 'RESTAURANT',
    targetId: restAId,
    metadata: { note: 'Development sample workspace initialized' },
    createdAt: now,
  });

  return baseState;
}

/** Thrown when another server instance saved first. The client retries automatically. */
export class StoreConflictError extends Error {
  statusCode = 409;
  code = 'CONCURRENT_UPDATE';
  constructor(message = 'Data was changed by someone else at the same time. Please retry.') {
    super(message);
  }
}

export class StoreSyncError extends Error {
  statusCode = 503;
  code = 'STORAGE_UNAVAILABLE';
  constructor(detail: string) {
    super(`Could not save to the database: ${detail}`);
  }
}

export interface DataStoreOptions {
  backend: StateBackend<StoreState> | null;
  blobs: BlobStore;
}

/**
 * Holds the whole application state in memory and persists it through a
 * StateBackend (Supabase / local file). See persistence.ts for the rules.
 *
 * Request lifecycle (driven by the API router):
 *   ensureLoaded()  -> state is fresh (version checked against storage)
 *   ...domain code mutates state and calls save()...
 *   flush()         -> one compare-and-swap write before the response is sent
 */
export class DataStoreManager {
  private state: StoreState;
  private version = 0; // storage version that `state` is based on; 0 = nothing stored yet
  private loaded = false;
  private dirty = false;
  private lastSyncError: string | null = null;
  readonly blobs: BlobStore;
  private backend: StateBackend<StoreState> | null;

  constructor(options: DataStoreOptions) {
    this.backend = options.backend;
    this.blobs = options.blobs;
    this.state = createInitialSeedState();
  }

  private async loadFull(): Promise<void> {
    if (!this.backend) return;
    const remote = await this.backend.load();
    if (remote) {
      this.state = remote.state;
      this.version = remote.version;
      this.loaded = true;
      await this.migrateLegacyBlobs();
      return;
    }
    // First run on an empty database: create the initial state.
    const initial = createInitialSeedState();
    const result = await this.backend.save(initial, 0);
    if (result.ok) {
      this.state = initial;
      this.version = result.version;
      this.loaded = true;
    } else {
      // Another instance bootstrapped at the same moment -> just load theirs.
      await this.loadFull();
    }
  }

  /** Older builds kept backup ZIPs (base64) inside the state. Move them to blob storage once. */
  private async migrateLegacyBlobs(): Promise<void> {
    const legacy = this.state.backupBlobs;
    if (!legacy || Object.keys(legacy).length === 0) return;
    for (const [jobId, base64] of Object.entries(legacy)) {
      const job = this.state.backupJobs.find((j) => j.id === jobId);
      if (!job) continue;
      await this.blobs.put(`${job.restaurantId}/${jobId}.zip`, Buffer.from(base64, 'base64'));
    }
    delete this.state.backupBlobs;
    this.dirty = true;
  }

  async ensureLoaded(): Promise<void> {
    if (!this.backend) return;
    try {
      if (!this.loaded) {
        await this.loadFull();
      } else if (this.backend.name !== 'local-file') {
        // (a local file is owned by this single process, so it never needs re-checking)
        // Another server instance (e.g. another Vercel function) may have saved. One tiny query.
        const remoteVersion = await this.backend.readVersion();
        if (remoteVersion !== null && remoteVersion !== this.version) await this.loadFull();
      }
      this.lastSyncError = null;
    } catch (err) {
      this.lastSyncError = err instanceof Error ? err.message : 'Storage load error';
      throw new StoreSyncError(this.lastSyncError);
    }
  }

  /** Domain code calls this after changing state. The write happens in flush(). */
  save(): void {
    this.dirty = true;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  /** Drop in-memory changes; the next ensureLoaded() re-reads storage. */
  invalidate(): void {
    this.dirty = false;
    this.loaded = false;
  }

  async flush(): Promise<void> {
    if (!this.dirty) return;
    if (!this.backend) {
      this.dirty = false;
      return;
    }
    try {
      const result = await this.backend.save(this.state, this.version);
      if (result.ok) {
        this.version = result.version;
        this.dirty = false;
        this.lastSyncError = null;
        return;
      }
    } catch (err) {
      this.invalidate();
      this.lastSyncError = err instanceof Error ? err.message : 'Storage write error';
      throw new StoreSyncError(this.lastSyncError);
    }
    this.invalidate();
    throw new StoreConflictError();
  }

  getLastSyncError(): string | null {
    return this.lastSyncError;
  }

  getBackendName(): string {
    return this.backend ? this.backend.name : isServerless() ? 'ephemeral-tmp' : 'none';
  }

  getState(): StoreState {
    return this.state;
  }

  resetForTesting(): StoreState {
    this.state = createInitialSeedState();
    return this.state;
  }
}

const IS_TEST_RUNTIME =
  process.env.NODE_ENV === 'test' ||
  process.execArgv.some((arg) => arg.includes('--test')) ||
  process.argv.some((arg) => arg.endsWith('.test.ts'));

function createDefaultStore(): DataStoreManager {
  if (IS_TEST_RUNTIME) return createIsolatedTestStore();
  const config = getSupabaseConfig();
  if (config.mode === 'supabase') {
    return new DataStoreManager({ backend: new SupabaseStateBackend<StoreState>(), blobs: new SupabaseBlobStore() });
  }
  // Vercel's /tmp directory is instance-local and is not durable between requests.
  // Keep health/read-only endpoints available, but the API router blocks mutations
  // until persistent storage is configured.
  if (config.mode === 'ephemeral-tmp') {
    return new DataStoreManager({ backend: null, blobs: new MemoryBlobStore() });
  }
  return new DataStoreManager({ backend: new FileStateBackend<StoreState>(), blobs: new FileBlobStore() });
}

export function createIsolatedTestStore(): DataStoreManager {
  return new DataStoreManager({ backend: null, blobs: new MemoryBlobStore() });
}

export const store = createDefaultStore();
