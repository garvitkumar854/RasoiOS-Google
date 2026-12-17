import { Decimal } from 'decimal.js';
import QRCode from 'qrcode';
import {
  calculateBillTotals,
  calculateLineTotalInr,
  addInr,
} from '../../../packages/shared/src/money.js';
import { getPermissionsForRole, hasPermission, TenantPermission } from '../../../packages/shared/src/rbac.js';
import {
  categorySchema,
  createBillSchema,
  createOrderSchema,
  createStaffSchema,
  diningAreaSchema,
  loginSchema,
  menuItemSchema,
  normalizeEmail,
  offerSchema,
  onboardingRestaurantSchema,
  recordPaymentSchema,
  registerSchema,
  settingsUpdateSchema,
  tableSchema,
  updateOrderStatusSchema,
} from '../../../packages/shared/src/schemas.js';
import {
  AuditLog,
  Bill,
  BillingCycle,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderSource,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantSettings,
  RestaurantStatus,
  RestaurantTable,
  StaffRole,
  SubscriptionPlan,
  SubscriptionStatus,
  User,
} from '../../../packages/shared/src/types.js';
import { backupBlobKey, buildTenantBackupArchive, executeSafeTenantRestore, parseAndVerifyBackupArchive } from './backupService.js';
import { generateId, generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from './crypto.js';
import { realtimeBus } from './realtime.js';
import { DataStoreManager, store as defaultStore } from './store.js';

export class DomainError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AuthContext {
  user: User;
  activeRestaurantId: string | null;
  role: StaffRole | null;
  tokenHash: string;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'restaurant';
}

export class DomainService {
  private storeManager: DataStoreManager;

  constructor(storeManager: DataStoreManager = defaultStore) {
    this.storeManager = storeManager;
  }

  private get state() {
    return this.storeManager.getState();
  }

  private persist(): void {
    this.storeManager.save();
  }

  private recordAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>): void {
    this.state.auditLogs.unshift({
      ...entry,
      id: generateId(),
      createdAt: new Date().toISOString(),
    });
  }

  private toSafeUser(user: User) {
    return {
      id: user.id,
      email: user.normalizedEmail,
      name: user.name,
      mobile: user.mobile,
      emailVerifiedAt: user.emailVerifiedAt,
      isPlatformAdmin: user.isPlatformAdmin,
      createdAt: user.createdAt,
    };
  }

  // ==================== AUTH & ONBOARDING ====================

  register(input: unknown) {
    const data = registerSchema.parse(input);
    const normalizedEmail = normalizeEmail(data.email);
    const existing = this.state.users.find((u) => u.normalizedEmail === normalizedEmail);
    if (existing) {
      throw new DomainError(
        'An account with this email already exists. Please sign in or reset your password.',
        409,
        'EMAIL_EXISTS'
      );
    }

    const hasEmailProvider = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
    const verificationToken = generateOpaqueToken(18);
    const nowIso = new Date().toISOString();
    const user: User = {
      id: generateId(),
      normalizedEmail,
      name: data.name,
      mobile: data.mobile,
      passwordHash: hashPassword(data.password),
      // Auto-verify if no external email provider is configured so user signs in directly
      emailVerifiedAt: !hasEmailProvider ? nowIso : null,
      verificationToken,
      resetToken: null,
      resetTokenExpiresAt: null,
      isPlatformAdmin: false,
      createdAt: nowIso,
    };
    this.state.users.push(user);

    const rawSessionToken = generateOpaqueToken(32);
    this.state.sessions.push({
      tokenHash: sha256Hex(rawSessionToken),
      userId: user.id,
      activeRestaurantId: null,
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });
    this.persist();

    return {
      user: this.toSafeUser(user),
      sessionToken: rawSessionToken,
      autoVerified: !hasEmailProvider,
      emailProviderConfigured: hasEmailProvider,
      devVerificationToken: hasEmailProvider ? undefined : verificationToken,
    };
  }

  verifyEmail(token: string) {
    const user = this.state.users.find((u) => u.verificationToken === token);
    if (!user) {
      throw new DomainError('Invalid or expired verification token.', 400, 'INVALID_TOKEN');
    }
    user.emailVerifiedAt = new Date().toISOString();
    user.verificationToken = null;
    this.persist();
    return { verified: true, user: this.toSafeUser(user) };
  }

  resendVerification(emailInput: string) {
    const normalized = normalizeEmail(emailInput);
    const user = this.state.users.find((u) => u.normalizedEmail === normalized);
    if (!user) {
      return { sent: true };
    }
    if (user.emailVerifiedAt) {
      return { sent: false, alreadyVerified: true };
    }
    user.verificationToken = generateOpaqueToken(18);
    this.persist();
    const hasEmailProvider = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
    return {
      sent: true,
      emailProviderConfigured: hasEmailProvider,
      devVerificationToken: !hasEmailProvider ? user.verificationToken : undefined,
    };
  }

  login(input: unknown) {
    const data = loginSchema.parse(input);
    const normalized = normalizeEmail(data.email);
    const user = this.state.users.find((u) => u.normalizedEmail === normalized);
    if (!user || !verifyPassword(data.password, user.passwordHash)) {
      throw new DomainError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const activeMemberships = this.state.memberships.filter((m) => m.userId === user.id && m.isActive);
    const firstRestaurantId = activeMemberships[0]?.restaurantId ?? null;

    const rawSessionToken = generateOpaqueToken(32);
    this.state.sessions.push({
      tokenHash: sha256Hex(rawSessionToken),
      userId: user.id,
      activeRestaurantId: firstRestaurantId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });
    this.persist();

    return {
      sessionToken: rawSessionToken,
      me: this.getMe(user, firstRestaurantId),
    };
  }

  forgotPassword(emailInput: string) {
    const normalized = normalizeEmail(emailInput);
    const user = this.state.users.find((u) => u.normalizedEmail === normalized);
    if (!user) {
      return { sent: true };
    }
    user.resetToken = generateOpaqueToken(18);
    user.resetTokenExpiresAt = new Date(Date.now() + 3600_000).toISOString();
    this.persist();
    return {
      sent: true,
      devResetToken: process.env.NODE_ENV !== 'production' ? user.resetToken : undefined,
    };
  }

  resetPassword(token: string, newPassword: string) {
    if (newPassword.length < 8) {
      throw new DomainError('Password must be at least 8 characters.', 400);
    }
    const user = this.state.users.find(
      (u) => u.resetToken === token && u.resetTokenExpiresAt && new Date(u.resetTokenExpiresAt).getTime() > Date.now()
    );
    if (!user) {
      throw new DomainError('Invalid or expired password reset token.', 400, 'INVALID_TOKEN');
    }
    user.passwordHash = hashPassword(newPassword);
    user.resetToken = null;
    user.resetTokenExpiresAt = null;
    this.state.sessions = this.state.sessions.filter((s) => s.userId !== user.id);
    this.persist();
    return { reset: true };
  }

  authenticateToken(rawToken: string | null | undefined): AuthContext {
    if (!rawToken) {
      throw new DomainError('Authentication required.', 401, 'UNAUTHORIZED');
    }
    const tokenHash = sha256Hex(rawToken);
    const session = this.state.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session || new Date(session.expiresAt).getTime() < Date.now()) {
      throw new DomainError('Session expired or invalid.', 401, 'UNAUTHORIZED');
    }
    const user = this.state.users.find((u) => u.id === session.userId);
    if (!user) {
      throw new DomainError('User account not found.', 401, 'UNAUTHORIZED');
    }

    let role: StaffRole | null = null;
    let activeRestaurantId = session.activeRestaurantId;
    if (activeRestaurantId) {
      const mem = this.state.memberships.find(
        (m) => m.restaurantId === activeRestaurantId && m.userId === user.id && m.isActive
      );
      if (mem) {
        role = mem.role;
      } else {
        activeRestaurantId = null;
      }
    }

    return { user, activeRestaurantId, role, tokenHash };
  }

  logout(tokenHash: string) {
    this.state.sessions = this.state.sessions.filter((s) => s.tokenHash !== tokenHash);
    this.persist();
    return { loggedOut: true };
  }

  switchWorkspace(ctx: AuthContext, restaurantId: string) {
    const mem = this.state.memberships.find(
      (m) => m.restaurantId === restaurantId && m.userId === ctx.user.id && m.isActive
    );
    if (!mem) {
      throw new DomainError('Forbidden: you do not belong to this restaurant workspace.', 403, 'FORBIDDEN');
    }
    const session = this.state.sessions.find((s) => s.tokenHash === ctx.tokenHash);
    if (session) {
      session.activeRestaurantId = restaurantId;
      this.persist();
    }
    return this.getMe(ctx.user, restaurantId);
  }

  getMe(user: User, activeRestaurantId: string | null) {
    const memberships = this.state.memberships
      .filter((m) => m.userId === user.id && m.isActive)
      .map((m) => {
        const r = this.state.restaurants.find((rest) => rest.id === m.restaurantId);
        const sub = this.state.subscriptions.find((s) => s.restaurantId === m.restaurantId);
        const plan = sub ? this.state.plans.find((p) => p.id === sub.planId) : null;
        return {
          membershipId: m.id,
          restaurantId: m.restaurantId,
          restaurantName: r?.name ?? 'Unknown',
          restaurantSlug: r?.slug ?? '',
          restaurantStatus: r?.status ?? RestaurantStatus.ACTIVE,
          role: m.role,
          permissions: getPermissionsForRole(m.role),
          subscriptionStatus: sub?.status ?? null,
          planName: plan?.name ?? null,
        };
      });

    const activeMembership =
      memberships.find((m) => m.restaurantId === activeRestaurantId) ?? memberships[0] ?? null;

    const emailHash = sha256Hex(user.normalizedEmail);
    const trialUsed = this.state.trialEligibility.some((t) => t.normalizedEmailHash === emailHash);

    return {
      user: this.toSafeUser(user),
      memberships,
      activeWorkspace: activeMembership,
      trialEligible: !trialUsed,
    };
  }

  onboardRestaurant(ctx: AuthContext, input: unknown) {
    if (!ctx.user.emailVerifiedAt) {
      throw new DomainError('Please verify your email address before creating a restaurant workspace.', 403, 'EMAIL_NOT_VERIFIED');
    }

    const data = onboardingRestaurantSchema.parse(input);
    const emailHash = sha256Hex(ctx.user.normalizedEmail);
    const alreadyUsedTrial = this.state.trialEligibility.some((t) => t.normalizedEmailHash === emailHash);

    let slugBase = slugify(data.name);
    let slug = slugBase;
    let suffix = 1;
    while (this.state.restaurants.some((r) => r.slug === slug)) {
      slug = `${slugBase}-${suffix++}`;
    }

    const now = new Date().toISOString();
    const restaurantId = generateId();
    const restaurant: Restaurant = {
      id: restaurantId,
      slug,
      name: data.name,
      description: data.description,
      businessEmail: data.businessEmail,
      contactNumber: data.contactNumber,
      address: data.address,
      city: data.city,
      state: data.state,
      postalCode: data.postalCode,
      country: data.country,
      gstin: data.gstin,
      logoDataUrl: data.logoDataUrl,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      status: RestaurantStatus.ACTIVE,
      lastActiveAt: now,
      createdAt: now,
    };

    const branchId = generateId();
    this.state.restaurants.push(restaurant);
    this.state.branches.push({
      id: branchId,
      restaurantId,
      name: `${data.name} - Main Outlet`,
      isPrimary: true,
      address: `${data.address}, ${data.city}, ${data.state} ${data.postalCode}`,
      isActive: true,
      createdAt: now,
    });

    this.state.memberships.push({
      id: generateId(),
      restaurantId,
      userId: ctx.user.id,
      role: StaffRole.OWNER,
      isActive: true,
      createdAt: now,
    });

    this.state.settings.push({
      id: generateId(),
      restaurantId,
      gstEnabled: Boolean(data.gstin),
      cgstPercent: '2.50',
      sgstPercent: '2.50',
      serviceChargePercent: '0.00',
      upiId: '',
      upiQrDataUrl: '',
      receiptHeader: data.name,
      receiptFooter: 'Thank you for dining with us!',
      brandAccentHex: '#C2410C',
      requireGuestPhone: false,
      customerMenuNotice: '',
    });

    // Plan & trial eligibility determination
    const requestedPlan =
      this.state.plans.find((p) => p.code === data.planCode && p.isActive) ??
      this.state.plans.find((p) => !p.isFree && p.isActive) ??
      this.state.plans[0];

    const freePlan = this.state.plans.find((p) => p.isFree && p.isActive);

    let subStatus: SubscriptionStatus;
    let selectedPlan = requestedPlan;
    let trialEndsAt: string | null = null;
    let renewsAt: string | null = null;

    if (!alreadyUsedTrial && !selectedPlan.isFree && selectedPlan.trialDays > 0) {
      subStatus = SubscriptionStatus.TRIALING;
      const days = selectedPlan.trialDays || this.state.platformSettings.defaultTrialDays;
      trialEndsAt = new Date(Date.now() + days * 86400_000).toISOString();
      renewsAt = trialEndsAt;
      this.state.trialEligibility.push({
        normalizedEmailHash: emailHash,
        trialUsedAt: now,
        firstRestaurantId: restaurantId,
        retentionUntil: new Date(Date.now() + 365 * 86400_000).toISOString(),
      });
    } else if (alreadyUsedTrial && freePlan && this.state.platformSettings.allowFreePlan) {
      selectedPlan = freePlan;
      subStatus = SubscriptionStatus.ACTIVE;
      renewsAt = null;
    } else if (selectedPlan.isFree) {
      subStatus = SubscriptionStatus.ACTIVE;
    } else {
      // Trial already consumed previously -> starts EXPIRED awaiting manual subscription activation
      subStatus = SubscriptionStatus.EXPIRED;
    }

    const subId = generateId();
    this.state.subscriptions.push({
      id: subId,
      restaurantId,
      planId: selectedPlan.id,
      status: subStatus,
      billingCycle: data.billingCycle,
      trialEndsAt,
      renewsAt,
      createdAt: now,
      updatedAt: now,
    });

    this.state.subscriptionHistory.unshift({
      id: generateId(),
      restaurantId,
      subscriptionId: subId,
      event: alreadyUsedTrial ? 'ONBOARDED_NO_DUPLICATE_TRIAL' : 'ONBOARDED_WITH_TRIAL',
      fromStatus: null,
      toStatus: subStatus,
      planName: selectedPlan.name,
      amountInr: '0.00',
      notes: alreadyUsedTrial
        ? 'Previous trial already claimed for this verified email; duplicate trial blocked.'
        : `Started ${selectedPlan.trialDays}-day free trial.`,
      createdAt: now,
    });

    // Update active session workspace
    const session = this.state.sessions.find((s) => s.tokenHash === ctx.tokenHash);
    if (session) {
      session.activeRestaurantId = restaurantId;
    }

    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'RESTAURANT_ONBOARDED',
      targetType: 'RESTAURANT',
      targetId: restaurantId,
      metadata: { slug, subStatus, trialGranted: !alreadyUsedTrial },
    });

    this.persist();

    return {
      restaurant,
      trialGranted: !alreadyUsedTrial && subStatus === SubscriptionStatus.TRIALING,
      subscriptionStatus: subStatus,
      planName: selectedPlan.name,
      me: this.getMe(ctx.user, restaurantId),
    };
  }

  // ==================== TENANT GUARD & ENTITLEMENTS ====================

  requireTenant(ctx: AuthContext, permission: TenantPermission): { restaurantId: string; restaurant: Restaurant; role: StaffRole } {
    if (!ctx.activeRestaurantId || !ctx.role) {
      throw new DomainError('No active restaurant workspace selected.', 403, 'NO_WORKSPACE');
    }
    const restaurant = this.state.restaurants.find((r) => r.id === ctx.activeRestaurantId);
    if (!restaurant || restaurant.status === RestaurantStatus.DELETED) {
      throw new DomainError('Restaurant workspace not found.', 404, 'NOT_FOUND');
    }
    if (restaurant.status === RestaurantStatus.SUSPENDED) {
      throw new DomainError('This restaurant workspace is currently suspended. Contact platform support.', 403, 'WORKSPACE_SUSPENDED');
    }
    if (!hasPermission(ctx.role, permission)) {
      throw new DomainError(`Forbidden: missing permission '${permission}'.`, 403, 'FORBIDDEN');
    }
    restaurant.lastActiveAt = new Date().toISOString();
    return { restaurantId: restaurant.id, restaurant, role: ctx.role };
  }

  private getSubscriptionAndPlan(restaurantId: string) {
    const sub = this.state.subscriptions.find((s) => s.restaurantId === restaurantId);
    const plan = sub ? this.state.plans.find((p) => p.id === sub.planId) : null;
    return { sub, plan };
  }

  private assertEntitlement(restaurantId: string, featureKey: string, currentCount?: number): void {
    const { sub, plan } = this.getSubscriptionAndPlan(restaurantId);
    if (!sub || !plan) {
      throw new DomainError('No active subscription found.', 403, 'SUBSCRIPTION_REQUIRED');
    }
    if (sub.status === SubscriptionStatus.SUSPENDED || sub.status === SubscriptionStatus.CANCELLED || sub.status === SubscriptionStatus.EXPIRED) {
      throw new DomainError(`Subscription is ${sub.status}. Please renew to continue.`, 403, 'SUBSCRIPTION_INACTIVE');
    }
    const ent = plan.entitlements.find((e) => e.featureKey === featureKey);
    if (ent && !ent.isEnabled) {
      throw new DomainError(`Your current plan (${plan.name}) does not include ${ent.label}.`, 403, 'ENTITLEMENT_DISABLED');
    }
    if (ent && ent.limitValue !== null && currentCount !== undefined && currentCount >= ent.limitValue) {
      throw new DomainError(`Plan limit reached: ${plan.name} allows up to ${ent.limitValue} (${ent.label}).`, 403, 'ENTITLEMENT_LIMIT');
    }
  }

  // ==================== RESTAURANT DASHBOARD & SETTINGS ====================

  getDashboard(ctx: AuthContext) {
    const { restaurantId, restaurant } = this.requireTenant(ctx, 'dashboard:read');
    const orders = this.state.orders.filter((o) => o.restaurantId === restaurantId);
    const bills = this.state.bills.filter((b) => b.restaurantId === restaurantId);
    const payments = this.state.payments.filter((p) => p.restaurantId === restaurantId && p.status === PaymentStatus.PAID);
    const tables = this.state.tables.filter((t) => t.restaurantId === restaurantId);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todaysOrders = orders.filter((o) => o.createdAt.slice(0, 10) === todayStr);
    const todaysRevenue = bills
      .filter((b) => b.createdAt.slice(0, 10) === todayStr && b.paymentStatus === PaymentStatus.PAID)
      .reduce((acc, b) => addInr(acc, b.totalPayableInr), '0.00');

    const totalCollected = payments.reduce((acc, p) => addInr(acc, p.amountInr), '0.00');
    const openOrderTableIds = new Set(
      orders
        .filter((o) => ![OrderStatus.SERVED, OrderStatus.CANCELLED].includes(o.status))
        .map((o) => o.tableId)
    );

    const byStatus = {
      pending: orders.filter((o) => o.status === OrderStatus.PENDING).length,
      accepted: orders.filter((o) => o.status === OrderStatus.ACCEPTED).length,
      preparing: orders.filter((o) => o.status === OrderStatus.PREPARING).length,
      ready: orders.filter((o) => o.status === OrderStatus.READY).length,
      served: orders.filter((o) => o.status === OrderStatus.SERVED).length,
    };

    const paymentSummary = {
      cash: payments.filter((p) => p.method === PaymentMethod.CASH).reduce((a, p) => addInr(a, p.amountInr), '0.00'),
      upi: payments.filter((p) => p.method === PaymentMethod.UPI).reduce((a, p) => addInr(a, p.amountInr), '0.00'),
      card: payments.filter((p) => p.method === PaymentMethod.CARD).reduce((a, p) => addInr(a, p.amountInr), '0.00'),
    };

    const recentActivity = this.state.auditLogs
      .filter((a) => a.restaurantId === restaurantId)
      .slice(0, 10);

    const { sub, plan } = this.getSubscriptionAndPlan(restaurantId);

    return {
      restaurant,
      metrics: {
        todaysOrdersCount: todaysOrders.length,
        todaysRevenueInr: todaysRevenue,
        totalCollectedInr: totalCollected,
        openTablesCount: openOrderTableIds.size,
        totalTablesCount: tables.length,
        byStatus,
      },
      paymentSummary,
      recentOrders: orders.slice(0, 6),
      recentActivity,
      subscription: sub,
      plan,
    };
  }

  getSettings(ctx: AuthContext) {
    const { restaurantId, restaurant } = this.requireTenant(ctx, 'dashboard:read');
    const settings = this.state.settings.find((s) => s.restaurantId === restaurantId)!;
    const branches = this.state.branches.filter((b) => b.restaurantId === restaurantId);
    return { restaurant, settings, branches };
  }

  updateSettings(ctx: AuthContext, input: unknown) {
    const { restaurantId, restaurant } = this.requireTenant(ctx, 'settings:write');
    const data = settingsUpdateSchema.parse(input);
    const settings = this.state.settings.find((s) => s.restaurantId === restaurantId)!;

    if (data.restaurantName !== undefined) restaurant.name = data.restaurantName;
    if (data.description !== undefined) restaurant.description = data.description;
    if (data.businessEmail !== undefined) restaurant.businessEmail = data.businessEmail;
    if (data.contactNumber !== undefined) restaurant.contactNumber = data.contactNumber;
    if (data.address !== undefined) restaurant.address = data.address;
    if (data.city !== undefined) restaurant.city = data.city;
    if (data.state !== undefined) restaurant.state = data.state;
    if (data.postalCode !== undefined) restaurant.postalCode = data.postalCode;
    if (data.gstin !== undefined) restaurant.gstin = data.gstin;
    if (data.logoDataUrl !== undefined) restaurant.logoDataUrl = data.logoDataUrl;
    if (data.timezone !== undefined) restaurant.timezone = data.timezone;

    if (data.gstEnabled !== undefined) settings.gstEnabled = data.gstEnabled;
    if (data.cgstPercent !== undefined) settings.cgstPercent = data.cgstPercent;
    if (data.sgstPercent !== undefined) settings.sgstPercent = data.sgstPercent;
    if (data.serviceChargePercent !== undefined) settings.serviceChargePercent = data.serviceChargePercent;
    if (data.upiId !== undefined) settings.upiId = data.upiId;
    if (data.upiQrDataUrl !== undefined) settings.upiQrDataUrl = data.upiQrDataUrl;
    if (data.receiptHeader !== undefined) settings.receiptHeader = data.receiptHeader;
    if (data.receiptFooter !== undefined) settings.receiptFooter = data.receiptFooter;
    if (data.brandAccentHex !== undefined) settings.brandAccentHex = data.brandAccentHex;
    if (data.requireGuestPhone !== undefined) settings.requireGuestPhone = data.requireGuestPhone;
    if (data.customerMenuNotice !== undefined) settings.customerMenuNotice = data.customerMenuNotice;

    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'SETTINGS_UPDATED',
      targetType: 'RESTAURANT_SETTINGS',
      targetId: settings.id,
      metadata: { gstEnabled: settings.gstEnabled, cgst: settings.cgstPercent, sgst: settings.sgstPercent },
    });
    this.persist();
    return { restaurant, settings };
  }

  // ==================== MENU MANAGEMENT ====================

  listMenu(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:read');
    const categories = this.state.categories
      .filter((c) => c.restaurantId === restaurantId)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const items = this.state.menuItems
      .filter((i) => i.restaurantId === restaurantId)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    return { categories, items };
  }

  createCategory(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:write');
    const data = categorySchema.parse(input);
    const category: MenuCategory = {
      id: generateId(),
      restaurantId,
      name: data.name,
      hindiName: data.hindiName,
      displayOrder: data.displayOrder,
      isActive: data.isActive,
    };
    this.state.categories.push(category);
    this.persist();
    return category;
  }

  updateCategory(ctx: AuthContext, categoryId: string, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:write');
    const category = this.state.categories.find((c) => c.id === categoryId && c.restaurantId === restaurantId);
    if (!category) throw new DomainError('Category not found.', 404);
    const data = categorySchema.partial().parse(input);
    Object.assign(category, data);
    this.persist();
    return category;
  }

  deleteCategory(ctx: AuthContext, categoryId: string) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:write');
    const idx = this.state.categories.findIndex((c) => c.id === categoryId && c.restaurantId === restaurantId);
    if (idx < 0) throw new DomainError('Category not found.', 404);
    this.state.categories.splice(idx, 1);
    this.state.menuItems = this.state.menuItems.filter((i) => !(i.restaurantId === restaurantId && i.categoryId === categoryId));
    this.persist();
    return { deleted: true };
  }

  createMenuItem(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:write');
    const data = menuItemSchema.parse(input);
    const cat = this.state.categories.find((c) => c.id === data.categoryId && c.restaurantId === restaurantId);
    if (!cat) throw new DomainError('Category does not belong to this restaurant.', 404);
    const item: MenuItem = {
      id: generateId(),
      restaurantId,
      categoryId: data.categoryId,
      name: data.name,
      hindiName: data.hindiName,
      description: data.description,
      imageDataUrl: data.imageDataUrl,
      priceInr: new Decimal(data.priceInr).toFixed(2),
      isVeg: data.isVeg,
      spiceLevel: data.spiceLevel,
      isBestseller: data.isBestseller,
      isAvailable: data.isAvailable,
      outOfStock: data.outOfStock,
      displayOrder: data.displayOrder,
      variants: data.variants,
      addons: data.addons,
    };
    this.state.menuItems.push(item);
    this.persist();
    return item;
  }

  updateMenuItem(ctx: AuthContext, itemId: string, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:write');
    const item = this.state.menuItems.find((i) => i.id === itemId && i.restaurantId === restaurantId);
    if (!item) throw new DomainError('Menu item not found.', 404);
    const data = menuItemSchema.partial().parse(input);
    if (data.categoryId) {
      const cat = this.state.categories.find((c) => c.id === data.categoryId && c.restaurantId === restaurantId);
      if (!cat) throw new DomainError('Invalid category for this restaurant.', 404);
    }
    Object.assign(item, data);
    if (data.priceInr) item.priceInr = new Decimal(data.priceInr).toFixed(2);
    this.persist();
    return item;
  }

  deleteMenuItem(ctx: AuthContext, itemId: string) {
    const { restaurantId } = this.requireTenant(ctx, 'menu:write');
    const idx = this.state.menuItems.findIndex((i) => i.id === itemId && i.restaurantId === restaurantId);
    if (idx < 0) throw new DomainError('Menu item not found.', 404);
    this.state.menuItems.splice(idx, 1);
    this.persist();
    return { deleted: true };
  }

  // ==================== TABLES & QR CODES ====================

  async listTablesAndQr(ctx: AuthContext, baseUrl: string) {
    const { restaurantId, restaurant } = this.requireTenant(ctx, 'tables:read');
    const diningAreas = this.state.diningAreas.filter((d) => d.restaurantId === restaurantId);
    const tables = this.state.tables.filter((t) => t.restaurantId === restaurantId);
    const tokens = this.state.qrTokens.filter((q) => q.restaurantId === restaurantId && q.isActive);

    const enrichedTables = await Promise.all(
      tables.map(async (t) => {
        const activeToken = tokens.find((q) => q.tableId === t.id);
        const qrPath = activeToken ? `/r/${restaurant.slug}/table/${activeToken.token}` : null;
        const qrFullUrl = qrPath ? `${baseUrl}${qrPath}` : null;
        const qrSvg = qrFullUrl
          ? await QRCode.toString(qrFullUrl, { type: 'svg', margin: 1, width: 220 })
          : null;
        const qrPngDataUrl = qrFullUrl
          ? await QRCode.toDataURL(qrFullUrl, { margin: 2, width: 420 })
          : null;
        return {
          ...t,
          areaName: diningAreas.find((d) => d.id === t.diningAreaId)?.name ?? 'Main',
          activeToken: activeToken?.token ?? null,
          qrPath,
          qrFullUrl,
          qrSvg,
          qrPngDataUrl,
        };
      })
    );

    return { diningAreas, tables: enrichedTables };
  }

  createDiningArea(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'tables:write');
    const data = diningAreaSchema.parse(input);
    const area = { id: generateId(), restaurantId, name: data.name };
    this.state.diningAreas.push(area);
    this.persist();
    return area;
  }

  createTable(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'tables:write');
    const existingCount = this.state.tables.filter((t) => t.restaurantId === restaurantId).length;
    this.assertEntitlement(restaurantId, 'max_tables', existingCount);

    const data = tableSchema.parse(input);
    const area = this.state.diningAreas.find((a) => a.id === data.diningAreaId && a.restaurantId === restaurantId);
    if (!area) throw new DomainError('Dining area not found in this restaurant.', 404);

    if (this.state.tables.some((t) => t.restaurantId === restaurantId && t.tableNumber === data.tableNumber)) {
      throw new DomainError(`Table number ${data.tableNumber} already exists.`, 409);
    }

    const table: RestaurantTable = {
      id: generateId(),
      restaurantId,
      diningAreaId: data.diningAreaId,
      tableNumber: data.tableNumber,
      name: data.name,
      capacity: data.capacity,
    };
    this.state.tables.push(table);

    const qrToken = {
      id: generateId(),
      restaurantId,
      tableId: table.id,
      token: generateOpaqueToken(18),
      isActive: true,
      createdAt: new Date().toISOString(),
      revokedAt: null,
    };
    this.state.qrTokens.push(qrToken);
    this.persist();
    return { table, qrToken };
  }

  regenerateTableQr(ctx: AuthContext, tableId: string) {
    const { restaurantId } = this.requireTenant(ctx, 'tables:write');
    const table = this.state.tables.find((t) => t.id === tableId && t.restaurantId === restaurantId);
    if (!table) throw new DomainError('Table not found.', 404);

    const now = new Date().toISOString();
    for (const q of this.state.qrTokens) {
      if (q.restaurantId === restaurantId && q.tableId === tableId && q.isActive) {
        q.isActive = false;
        q.revokedAt = now;
      }
    }

    const newQr = {
      id: generateId(),
      restaurantId,
      tableId,
      token: generateOpaqueToken(18),
      isActive: true,
      createdAt: now,
      revokedAt: null,
    };
    this.state.qrTokens.push(newQr);
    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'TABLE_QR_REGENERATED',
      targetType: 'TABLE',
      targetId: tableId,
      metadata: { tableNumber: table.tableNumber },
    });
    this.persist();
    return newQr;
  }

  revokeTableQr(ctx: AuthContext, tableId: string) {
    const { restaurantId } = this.requireTenant(ctx, 'tables:write');
    const table = this.state.tables.find((t) => t.id === tableId && t.restaurantId === restaurantId);
    if (!table) throw new DomainError('Table not found.', 404);
    const now = new Date().toISOString();
    for (const q of this.state.qrTokens) {
      if (q.restaurantId === restaurantId && q.tableId === tableId && q.isActive) {
        q.isActive = false;
        q.revokedAt = now;
      }
    }
    this.persist();
    return { revoked: true };
  }

  deleteTable(ctx: AuthContext, tableId: string) {
    const { restaurantId } = this.requireTenant(ctx, 'tables:write');
    const idx = this.state.tables.findIndex((t) => t.id === tableId && t.restaurantId === restaurantId);
    if (idx < 0) throw new DomainError('Table not found.', 404);
    this.state.tables.splice(idx, 1);
    this.state.qrTokens = this.state.qrTokens.filter((q) => !(q.restaurantId === restaurantId && q.tableId === tableId));
    this.persist();
    return { deleted: true };
  }

  // ==================== PUBLIC CUSTOMER QR MENU & ORDERING ====================

  resolvePublicQrTable(slug: string, token: string) {
    const restaurant = this.state.restaurants.find((r) => r.slug === slug);
    if (!restaurant || restaurant.status !== RestaurantStatus.ACTIVE) {
      throw new DomainError('Restaurant menu is currently unavailable.', 404);
    }

    const qr = this.state.qrTokens.find(
      (q) => q.restaurantId === restaurant.id && q.token === token && q.isActive
    );
    if (!qr) {
      throw new DomainError('This table QR code is invalid or has been revoked. Please ask your waiter.', 403, 'QR_REVOKED');
    }

    const table = this.state.tables.find((t) => t.id === qr.tableId && t.restaurantId === restaurant.id);
    if (!table) {
      throw new DomainError('Table not found.', 404);
    }

    const settings = this.state.settings.find((s) => s.restaurantId === restaurant.id)!;
    const categories = this.state.categories
      .filter((c) => c.restaurantId === restaurant.id && c.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const items = this.state.menuItems
      .filter((i) => i.restaurantId === restaurant.id && i.isAvailable)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const activeOffers = this.state.offers.filter(
      (o) =>
        o.restaurantId === restaurant.id &&
        o.isActive &&
        new Date(o.startsAt).getTime() <= Date.now() &&
        new Date(o.endsAt).getTime() >= Date.now()
    );

    return {
      restaurant: {
        id: restaurant.id,
        slug: restaurant.slug,
        name: restaurant.name,
        description: restaurant.description,
        city: restaurant.city,
        logoDataUrl: restaurant.logoDataUrl,
        currency: restaurant.currency,
      },
      branding: {
        brandAccentHex: settings.brandAccentHex,
        requireGuestPhone: settings.requireGuestPhone,
        customerMenuNotice: settings.customerMenuNotice,
        upiId: settings.upiId,
        upiQrDataUrl: settings.upiQrDataUrl,
        gstEnabled: settings.gstEnabled,
        cgstPercent: settings.cgstPercent,
        sgstPercent: settings.sgstPercent,
        serviceChargePercent: settings.serviceChargePercent,
      },
      table,
      categories,
      items,
      activeOffers,
    };
  }

  private buildOrderInternal(
    restaurant: Restaurant,
    table: RestaurantTable,
    source: OrderSource,
    actorUserId: string | null,
    input: ReturnType<typeof createOrderSchema.parse>
  ) {
    // Idempotency guard per restaurant
    const existing = this.state.orders.find(
      (o) => o.restaurantId === restaurant.id && o.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return { order: existing, deduplicated: true };
    }

    const branch = this.state.branches.find((b) => b.restaurantId === restaurant.id && b.isPrimary) ??
      this.state.branches.find((b) => b.restaurantId === restaurant.id);
    if (!branch) throw new DomainError('No active branch configured.', 500);

    const orderId = generateId();
    const orderItems: OrderItem[] = [];

    for (const line of input.items) {
      const menuItem = this.state.menuItems.find(
        (m) => m.id === line.menuItemId && m.restaurantId === restaurant.id && m.isAvailable && !m.outOfStock
      );
      if (!menuItem) {
        throw new DomainError('One or more selected menu items are unavailable or out of stock.', 400, 'ITEM_UNAVAILABLE');
      }

      let variantName: string | null = null;
      let variantDelta = '0.00';
      if (line.variantId) {
        const v = menuItem.variants.find((vr) => vr.id === line.variantId);
        if (!v) throw new DomainError(`Invalid variant for ${menuItem.name}.`, 400);
        variantName = v.name;
        variantDelta = v.priceDeltaInr;
      }

      const selectedAddons: { name: string; priceInr: string }[] = [];
      let addonsTotal = new Decimal(0);
      for (const addonId of line.addonIds) {
        const ad = menuItem.addons.find((a) => a.id === addonId);
        if (!ad) throw new DomainError(`Invalid add-on for ${menuItem.name}.`, 400);
        selectedAddons.push({ name: ad.name, priceInr: ad.priceInr });
        addonsTotal = addonsTotal.plus(new Decimal(ad.priceInr));
      }

      const { unitPriceInr, lineTotalInr } = calculateLineTotalInr(
        menuItem.priceInr,
        variantDelta,
        addonsTotal.toFixed(2),
        line.quantity
      );

      orderItems.push({
        id: generateId(),
        restaurantId: restaurant.id,
        orderId,
        menuItemId: menuItem.id,
        categoryId: menuItem.categoryId,
        itemName: menuItem.name,
        quantity: line.quantity,
        unitPriceInr,
        variantName,
        addons: selectedAddons,
        lineTotalInr,
        notes: line.notes,
      });
    }

    const prefix = restaurant.slug.slice(0, 2).toUpperCase();
    const countForRest = this.state.orders.filter((o) => o.restaurantId === restaurant.id).length;
    const orderNumber = `${prefix}-${1001 + countForRest}`;
    const now = new Date().toISOString();

    const order: Order = {
      id: orderId,
      restaurantId: restaurant.id,
      branchId: branch.id,
      tableId: table.id,
      tableLabel: `${table.tableNumber} · ${table.name}`,
      orderNumber,
      idempotencyKey: input.idempotencyKey,
      source,
      status: OrderStatus.PENDING,
      guestName: input.guestName || 'Walk-in Guest',
      guestPhone: input.guestPhone || '',
      notes: input.notes || '',
      items: orderItems,
      statusHistory: [
        { id: generateId(), status: OrderStatus.PENDING, changedByUserId: actorUserId, changedAt: now },
      ],
      createdAt: now,
      updatedAt: now,
    };

    this.state.orders.unshift(order);

    if (input.guestName || input.guestPhone) {
      const existingCust = this.state.customers.find(
        (c) => c.restaurantId === restaurant.id && input.guestPhone && c.phone === input.guestPhone
      );
      if (existingCust) {
        existingCust.visitCount += 1;
      } else {
        this.state.customers.push({
          id: generateId(),
          restaurantId: restaurant.id,
          name: input.guestName || 'Guest',
          phone: input.guestPhone || '',
          visitCount: 1,
          createdAt: now,
        });
      }
    }

    this.persist();

    realtimeBus.emitTenantEvent({
      type: 'ORDER_CREATED',
      restaurantId: restaurant.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      timestamp: now,
    });

    return { order, deduplicated: false };
  }

  createPublicQrOrder(slug: string, token: string, input: unknown) {
    const resolved = this.resolvePublicQrTable(slug, token);
    const data = createOrderSchema.parse(input);
    const restaurant = this.state.restaurants.find((r) => r.id === resolved.restaurant.id)!;
    const settings = this.state.settings.find((s) => s.restaurantId === restaurant.id)!;

    if (settings.requireGuestPhone && !data.guestPhone.trim()) {
      throw new DomainError('Guest phone number is required by this restaurant.', 400);
    }

    const { order, deduplicated } = this.buildOrderInternal(restaurant, resolved.table, OrderSource.QR, null, data);
    // Calculate server preview bill estimate
    const estimate = calculateBillTotals(
      order.items.map((i) => ({ categoryId: i.categoryId, unitPriceInr: i.unitPriceInr, quantity: i.quantity })),
      settings,
      null
    );
    return { order, deduplicated, estimate };
  }

  getPublicOrderStatus(slug: string, orderId: string, token: string) {
    const resolved = this.resolvePublicQrTable(slug, token);
    const order = this.state.orders.find(
      (o) => o.id === orderId && o.restaurantId === resolved.restaurant.id && o.tableId === resolved.table.id
    );
    if (!order) throw new DomainError('Order not found for this table.', 404);
    const bill = this.state.bills.find((b) => b.orderId === order.id && b.restaurantId === resolved.restaurant.id) ?? null;
    const settings = this.state.settings.find((s) => s.restaurantId === resolved.restaurant.id)!;
    const estimate = calculateBillTotals(
      order.items.map((i) => ({ categoryId: i.categoryId, unitPriceInr: i.unitPriceInr, quantity: i.quantity })),
      settings,
      null
    );
    return {
      order,
      bill,
      estimate,
      upi: {
        upiId: settings.upiId,
        upiQrDataUrl: settings.upiQrDataUrl,
      },
    };
  }

  customerMarkUpiSubmitted(slug: string, orderId: string, token: string) {
    // CRITICAL SECURITY RULE: Customer clicking "I have paid" NEVER marks bill/order as paid.
    const resolved = this.resolvePublicQrTable(slug, token);
    const order = this.state.orders.find(
      (o) => o.id === orderId && o.restaurantId === resolved.restaurant.id && o.tableId === resolved.table.id
    );
    if (!order) throw new DomainError('Order not found.', 404);

    let bill = this.state.bills.find((b) => b.orderId === order.id && b.restaurantId === resolved.restaurant.id);
    if (!bill) {
      bill = this.createBillInternal(resolved.restaurant.id, order, null);
    }
    bill.customerMarkedUpiPaidAt = new Date().toISOString();
    // paymentStatus remains PENDING or PARTIALLY_PAID until staff verifies!
    this.persist();
    return {
      recordedNotice: true,
      paymentStatus: bill.paymentStatus,
      message: 'Payment confirmation request sent to cashier for verification.',
    };
  }

  // ==================== WAITER POS & KITCHEN (KDS) ====================

  listOrders(ctx: AuthContext, statusFilter?: string) {
    const { restaurantId } = this.requireTenant(ctx, 'orders:read');
    let orders = this.state.orders.filter((o) => o.restaurantId === restaurantId);
    if (statusFilter && statusFilter !== 'ALL') {
      orders = orders.filter((o) => o.status === statusFilter);
    }
    const billsByOrder = new Map(
      this.state.bills
        .filter((b) => b.restaurantId === restaurantId)
        .map((b) => [b.orderId, b])
    );
    return orders.map((o) => ({
      ...o,
      bill: billsByOrder.get(o.id) ?? null,
    }));
  }

  createWaiterOrder(ctx: AuthContext, input: unknown) {
    const { restaurantId, restaurant } = this.requireTenant(ctx, 'orders:create');
    const data = createOrderSchema.parse(input);
    if (!data.tableId) throw new DomainError('Table selection is required.', 400);
    const table = this.state.tables.find((t) => t.id === data.tableId && t.restaurantId === restaurantId);
    if (!table) throw new DomainError('Table not found in your restaurant.', 404);
    return this.buildOrderInternal(restaurant, table, OrderSource.WAITER, ctx.user.id, data);
  }

  editDraftOrder(ctx: AuthContext, orderId: string, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'orders:edit_draft');
    const order = this.state.orders.find((o) => o.id === orderId && o.restaurantId === restaurantId);
    if (!order) throw new DomainError('Order not found.', 404);
    if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.ACCEPTED) {
      throw new DomainError('Only PENDING or ACCEPTED orders can be edited.', 400);
    }
    const existingBill = this.state.bills.find((b) => b.orderId === order.id && b.restaurantId === restaurantId);
    if (existingBill && existingBill.paymentStatus === PaymentStatus.PAID) {
      throw new DomainError('Cannot edit a paid order.', 400);
    }

    const parsed = createOrderSchema.partial().parse(input);
    if (parsed.notes !== undefined) order.notes = parsed.notes;
    if (parsed.items && parsed.items.length > 0) {
      const nextItems: OrderItem[] = [];
      for (const line of parsed.items) {
        const menuItem = this.state.menuItems.find(
          (m) => m.id === line.menuItemId && m.restaurantId === restaurantId && m.isAvailable && !m.outOfStock
        );
        if (!menuItem) throw new DomainError('Selected menu item unavailable.', 400);
        let variantName: string | null = null;
        let variantDelta = '0.00';
        if (line.variantId) {
          const v = menuItem.variants.find((vr) => vr.id === line.variantId);
          if (!v) throw new DomainError('Invalid variant.', 400);
          variantName = v.name;
          variantDelta = v.priceDeltaInr;
        }
        const selectedAddons: { name: string; priceInr: string }[] = [];
        let addonsTotal = new Decimal(0);
        for (const adId of line.addonIds) {
          const ad = menuItem.addons.find((a) => a.id === adId);
          if (!ad) throw new DomainError('Invalid add-on.', 400);
          selectedAddons.push({ name: ad.name, priceInr: ad.priceInr });
          addonsTotal = addonsTotal.plus(new Decimal(ad.priceInr));
        }
        const { unitPriceInr, lineTotalInr } = calculateLineTotalInr(
          menuItem.priceInr,
          variantDelta,
          addonsTotal.toFixed(2),
          line.quantity
        );
        nextItems.push({
          id: generateId(),
          restaurantId,
          orderId: order.id,
          menuItemId: menuItem.id,
          categoryId: menuItem.categoryId,
          itemName: menuItem.name,
          quantity: line.quantity,
          unitPriceInr,
          variantName,
          addons: selectedAddons,
          lineTotalInr,
          notes: line.notes,
        });
      }
      order.items = nextItems;
    }
    order.updatedAt = new Date().toISOString();
    this.persist();
    realtimeBus.emitTenantEvent({
      type: 'ORDER_UPDATED',
      restaurantId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      timestamp: order.updatedAt,
    });
    return order;
  }

  updateOrderStatus(ctx: AuthContext, orderId: string, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'kitchen:update');
    this.assertEntitlement(restaurantId, 'kds_realtime');
    const data = updateOrderStatusSchema.parse(input);
    const order = this.state.orders.find((o) => o.id === orderId && o.restaurantId === restaurantId);
    if (!order) throw new DomainError('Order not found.', 404);

    const now = new Date().toISOString();
    order.status = data.status;
    order.updatedAt = now;
    order.statusHistory.push({
      id: generateId(),
      status: data.status,
      changedByUserId: ctx.user.id,
      changedAt: now,
    });
    this.persist();

    realtimeBus.emitTenantEvent({
      type: 'ORDER_UPDATED',
      restaurantId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      timestamp: now,
    });
    return order;
  }

  // ==================== BILLING, GST & PAYMENTS ====================

  private createBillInternal(restaurantId: string, order: Order, offerCode: string | null): Bill {
    const settings = this.state.settings.find((s) => s.restaurantId === restaurantId)!;
    let discountInput: {
      discountType: 'FIXED' | 'PERCENTAGE';
      discountValue: string;
      minOrderInr: string;
      applicableCategoryId: string | null;
    } | null = null;
    let appliedOfferCode: string | null = null;

    if (offerCode) {
      const normalizedCode = offerCode.trim().toUpperCase();
      const offer = this.state.offers.find(
        (o) => o.restaurantId === restaurantId && o.code === normalizedCode && o.isActive
      );
      if (!offer) throw new DomainError('Offer code not found or inactive.', 404);
      const nowMs = Date.now();
      if (nowMs < new Date(offer.startsAt).getTime() || nowMs > new Date(offer.endsAt).getTime()) {
        throw new DomainError('Offer code is outside its valid date window.', 400);
      }
      discountInput = {
        discountType: offer.discountType,
        discountValue: offer.discountValue,
        minOrderInr: offer.minOrderInr,
        applicableCategoryId: offer.applicableCategoryId,
      };
      appliedOfferCode = offer.code;
    }

    const totals = calculateBillTotals(
      order.items.map((i) => ({ categoryId: i.categoryId, unitPriceInr: i.unitPriceInr, quantity: i.quantity })),
      settings,
      discountInput
    );

    const existing = this.state.bills.find((b) => b.orderId === order.id && b.restaurantId === restaurantId);
    if (existing) {
      if (existing.paymentStatus === PaymentStatus.PAID) {
        throw new DomainError('Bill is already paid and locked.', 400);
      }
      existing.offerCode = appliedOfferCode;
      existing.subtotalInr = totals.subtotalInr;
      existing.discountInr = totals.discountInr;
      existing.taxableAmountInr = totals.taxableAmountInr;
      existing.serviceChargeInr = totals.serviceChargeInr;
      existing.cgstPercent = settings.gstEnabled ? settings.cgstPercent : '0.00';
      existing.sgstPercent = settings.gstEnabled ? settings.sgstPercent : '0.00';
      existing.cgstInr = totals.cgstInr;
      existing.sgstInr = totals.sgstInr;
      existing.totalPayableInr = totals.totalPayableInr;
      return existing;
    }

    const count = this.state.bills.filter((b) => b.restaurantId === restaurantId).length;
    const bill: Bill = {
      id: generateId(),
      restaurantId,
      orderId: order.id,
      billNumber: `INV-${order.orderNumber}-${count + 1}`,
      offerCode: appliedOfferCode,
      subtotalInr: totals.subtotalInr,
      discountInr: totals.discountInr,
      taxableAmountInr: totals.taxableAmountInr,
      serviceChargeInr: totals.serviceChargeInr,
      cgstPercent: settings.gstEnabled ? settings.cgstPercent : '0.00',
      sgstPercent: settings.gstEnabled ? settings.sgstPercent : '0.00',
      cgstInr: totals.cgstInr,
      sgstInr: totals.sgstInr,
      totalPayableInr: totals.totalPayableInr,
      paidAmountInr: '0.00',
      paymentStatus: PaymentStatus.PENDING,
      customerMarkedUpiPaidAt: null,
      createdAt: new Date().toISOString(),
    };
    this.state.bills.unshift(bill);
    return bill;
  }

  generateBill(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'billing:write');
    const data = createBillSchema.parse(input);
    const order = this.state.orders.find((o) => o.id === data.orderId && o.restaurantId === restaurantId);
    if (!order) throw new DomainError('Order not found.', 404);
    const bill = this.createBillInternal(restaurantId, order, data.offerCode ?? null);
    this.persist();
    return bill;
  }

  listBillsAndPayments(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'billing:read');
    const bills = this.state.bills.filter((b) => b.restaurantId === restaurantId);
    const payments = this.state.payments.filter((p) => p.restaurantId === restaurantId);
    const ordersById = new Map(
      this.state.orders.filter((o) => o.restaurantId === restaurantId).map((o) => [o.id, o])
    );
    return {
      bills: bills.map((b) => ({
        ...b,
        orderNumber: ordersById.get(b.orderId)?.orderNumber ?? '',
        tableLabel: ordersById.get(b.orderId)?.tableLabel ?? '',
      })),
      payments,
    };
  }

  recordPayment(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'payments:verify');
    const data = recordPaymentSchema.parse(input);
    const bill = this.state.bills.find((b) => b.id === data.billId && b.restaurantId === restaurantId);
    if (!bill) throw new DomainError('Bill not found.', 404);
    if (bill.paymentStatus === PaymentStatus.PAID) {
      throw new DomainError('This bill is already fully paid.', 400);
    }

    const now = new Date().toISOString();
    const createdPayments: Payment[] = [];

    if (data.method === PaymentMethod.SPLIT && data.splitLegs && data.splitLegs.length > 0) {
      for (const leg of data.splitLegs) {
        const legAmt = new Decimal(leg.amountInr);
        if (legAmt.lte(0)) continue;
        const pay: Payment = {
          id: generateId(),
          restaurantId,
          billId: bill.id,
          method: leg.method as PaymentMethod,
          amountInr: legAmt.toFixed(2),
          referenceId: leg.referenceId,
          status: PaymentStatus.PAID,
          verifiedByUserId: ctx.user.id,
          notes: data.notes || 'Split tender',
          createdAt: now,
        };
        this.state.payments.unshift(pay);
        createdPayments.push(pay);
      }
    } else {
      const payAmt = new Decimal(data.amountInr);
      if (payAmt.lte(0)) throw new DomainError('Payment amount must be greater than zero.', 400);
      const pay: Payment = {
        id: generateId(),
        restaurantId,
        billId: bill.id,
        method: data.method,
        amountInr: payAmt.toFixed(2),
        referenceId: data.referenceId,
        status: PaymentStatus.PAID,
        verifiedByUserId: ctx.user.id,
        notes: data.notes,
        createdAt: now,
      };
      this.state.payments.unshift(pay);
      createdPayments.push(pay);
    }

    const totalPaid = this.state.payments
      .filter((p) => p.restaurantId === restaurantId && p.billId === bill.id && p.status === PaymentStatus.PAID)
      .reduce((acc, p) => acc.plus(new Decimal(p.amountInr)), new Decimal(0));

    bill.paidAmountInr = totalPaid.toFixed(2);
    if (totalPaid.gte(new Decimal(bill.totalPayableInr))) {
      bill.paymentStatus = PaymentStatus.PAID;
    } else if (totalPaid.gt(0)) {
      bill.paymentStatus = PaymentStatus.PARTIALLY_PAID;
    }

    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'PAYMENT_RECORDED',
      targetType: 'BILL',
      targetId: bill.id,
      metadata: { billNumber: bill.billNumber, paidAmountInr: bill.paidAmountInr, status: bill.paymentStatus },
    });
    this.persist();

    realtimeBus.emitTenantEvent({
      type: 'PAYMENT_UPDATED',
      restaurantId,
      orderId: bill.orderId,
      orderNumber: bill.billNumber,
      status: bill.paymentStatus,
      timestamp: now,
    });

    return { bill, payments: createdPayments };
  }

  // ==================== OFFERS, STAFF, CUSTOMERS & REPORTS ====================

  listOffers(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'offers:read');
    return this.state.offers.filter((o) => o.restaurantId === restaurantId);
  }

  createOffer(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'offers:write');
    const data = offerSchema.parse(input);
    if (this.state.offers.some((o) => o.restaurantId === restaurantId && o.code === data.code)) {
      throw new DomainError(`Offer code ${data.code} already exists.`, 409);
    }
    const offer = { id: generateId(), restaurantId, ...data };
    this.state.offers.push(offer);
    this.persist();
    return offer;
  }

  toggleOffer(ctx: AuthContext, offerId: string, isActive: boolean) {
    const { restaurantId } = this.requireTenant(ctx, 'offers:write');
    const offer = this.state.offers.find((o) => o.id === offerId && o.restaurantId === restaurantId);
    if (!offer) throw new DomainError('Offer not found.', 404);
    offer.isActive = isActive;
    this.persist();
    return offer;
  }

  listCustomers(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'orders:read');
    return this.state.customers.filter((c) => c.restaurantId === restaurantId);
  }

  listStaff(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'staff:read');
    return this.state.memberships
      .filter((m) => m.restaurantId === restaurantId)
      .map((m) => {
        const u = this.state.users.find((usr) => usr.id === m.userId);
        return {
          membershipId: m.id,
          userId: m.userId,
          name: u?.name ?? 'Unknown',
          email: u?.normalizedEmail ?? '',
          mobile: u?.mobile ?? '',
          role: m.role,
          isActive: m.isActive,
          createdAt: m.createdAt,
        };
      });
  }

  createStaff(ctx: AuthContext, input: unknown) {
    const { restaurantId } = this.requireTenant(ctx, 'staff:manage');
    const currentStaffCount = this.state.memberships.filter((m) => m.restaurantId === restaurantId && m.isActive).length;
    this.assertEntitlement(restaurantId, 'max_staff', currentStaffCount);

    const data = createStaffSchema.parse(input);
    const email = normalizeEmail(data.email);
    let user = this.state.users.find((u) => u.normalizedEmail === email);
    const now = new Date().toISOString();

    if (!user) {
      user = {
        id: generateId(),
        normalizedEmail: email,
        name: data.name,
        mobile: data.mobile,
        passwordHash: hashPassword(data.password),
        emailVerifiedAt: now,
        verificationToken: null,
        resetToken: null,
        resetTokenExpiresAt: null,
        isPlatformAdmin: false,
        createdAt: now,
      };
      this.state.users.push(user);
    }

    if (this.state.memberships.some((m) => m.restaurantId === restaurantId && m.userId === user!.id)) {
      throw new DomainError('User already belongs to this restaurant workspace.', 409);
    }

    const membership = {
      id: generateId(),
      restaurantId,
      userId: user.id,
      role: data.role,
      isActive: true,
      createdAt: now,
    };
    this.state.memberships.push(membership);
    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'STAFF_ADDED',
      targetType: 'MEMBERSHIP',
      targetId: membership.id,
      metadata: { role: data.role, staffEmail: email },
    });
    this.persist();
    return membership;
  }

  updateStaffMembership(ctx: AuthContext, membershipId: string, updates: { role?: StaffRole; isActive?: boolean }) {
    const { restaurantId } = this.requireTenant(ctx, 'staff:manage');
    const mem = this.state.memberships.find((m) => m.id === membershipId && m.restaurantId === restaurantId);
    if (!mem) throw new DomainError('Staff membership not found.', 404);
    if (mem.role === StaffRole.OWNER) {
      throw new DomainError('Cannot modify the primary Owner membership.', 400);
    }
    if (updates.role && updates.role !== StaffRole.OWNER) mem.role = updates.role;
    if (updates.isActive !== undefined) mem.isActive = updates.isActive;
    this.persist();
    return mem;
  }

  getReports(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'reports:read');
    const orders = this.state.orders.filter((o) => o.restaurantId === restaurantId);
    const bills = this.state.bills.filter((b) => b.restaurantId === restaurantId);
    const payments = this.state.payments.filter((p) => p.restaurantId === restaurantId && p.status === PaymentStatus.PAID);

    // Daily orders & revenue grouped by YYYY-MM-DD
    const dailyMap = new Map<string, { date: string; orders: number; revenueInr: Decimal; cgstInr: Decimal; sgstInr: Decimal }>();
    for (const o of orders) {
      const day = o.createdAt.slice(0, 10);
      if (!dailyMap.has(day)) {
        dailyMap.set(day, { date: day, orders: 0, revenueInr: new Decimal(0), cgstInr: new Decimal(0), sgstInr: new Decimal(0) });
      }
      dailyMap.get(day)!.orders += 1;
    }
    for (const b of bills) {
      const day = b.createdAt.slice(0, 10);
      if (!dailyMap.has(day)) {
        dailyMap.set(day, { date: day, orders: 0, revenueInr: new Decimal(0), cgstInr: new Decimal(0), sgstInr: new Decimal(0) });
      }
      if (b.paymentStatus === PaymentStatus.PAID) {
        const entry = dailyMap.get(day)!;
        entry.revenueInr = entry.revenueInr.plus(new Decimal(b.totalPayableInr));
        entry.cgstInr = entry.cgstInr.plus(new Decimal(b.cgstInr));
        entry.sgstInr = entry.sgstInr.plus(new Decimal(b.sgstInr));
      }
    }

    const dailySeries = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        orders: d.orders,
        revenueInr: Number(d.revenueInr.toFixed(2)),
        cgstInr: Number(d.cgstInr.toFixed(2)),
        sgstInr: Number(d.sgstInr.toFixed(2)),
      }));

    // Orders by status
    const statusCounts: Record<string, number> = {};
    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
    }

    // Payment methods
    const methodTotals: Record<string, Decimal> = { CASH: new Decimal(0), UPI: new Decimal(0), CARD: new Decimal(0) };
    for (const p of payments) {
      const key = p.method;
      methodTotals[key] = (methodTotals[key] ?? new Decimal(0)).plus(new Decimal(p.amountInr));
    }

    // Top selling items
    const itemStats = new Map<string, { itemName: string; quantity: number; revenueInr: Decimal }>();
    for (const o of orders) {
      if (o.status === OrderStatus.CANCELLED) continue;
      for (const item of o.items) {
        const cur = itemStats.get(item.itemName) ?? { itemName: item.itemName, quantity: 0, revenueInr: new Decimal(0) };
        cur.quantity += item.quantity;
        cur.revenueInr = cur.revenueInr.plus(new Decimal(item.lineTotalInr));
        itemStats.set(item.itemName, cur);
      }
    }
    const topItems = Array.from(itemStats.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10)
      .map((i) => ({ itemName: i.itemName, quantity: i.quantity, revenueInr: i.revenueInr.toFixed(2) }));

    // GST Summary
    const paidBills = bills.filter((b) => b.paymentStatus === PaymentStatus.PAID);
    const gstSummary = paidBills.reduce(
      (acc, b) => ({
        taxableInr: addInr(acc.taxableInr, b.taxableAmountInr),
        cgstInr: addInr(acc.cgstInr, b.cgstInr),
        sgstInr: addInr(acc.sgstInr, b.sgstInr),
        serviceChargeInr: addInr(acc.serviceChargeInr, b.serviceChargeInr),
        grossInr: addInr(acc.grossInr, b.totalPayableInr),
      }),
      { taxableInr: '0.00', cgstInr: '0.00', sgstInr: '0.00', serviceChargeInr: '0.00', grossInr: '0.00' }
    );

    return {
      dailySeries,
      statusCounts,
      paymentMethods: Object.entries(methodTotals).map(([method, val]) => ({
        method,
        amountInr: val.toFixed(2),
      })),
      topItems,
      gstSummary,
    };
  }

  exportReportsCsv(ctx: AuthContext): string {
    const report = this.getReports(ctx);
    const lines = [
      'Section,Label,Metric1,Metric2,Metric3',
      ...report.dailySeries.map((d) => `Daily,${d.date},${d.orders},${d.revenueInr},${d.cgstInr + d.sgstInr}`),
      ...report.topItems.map((i) => `TopItem,"${i.itemName.replace(/"/g, '""')}",${i.quantity},${i.revenueInr},`),
      `GSTSummary,PaidBills,${report.gstSummary.taxableInr},${report.gstSummary.cgstInr},${report.gstSummary.sgstInr}`,
    ];
    return lines.join('\n');
  }

  // ==================== TENANT BACKUPS & SAFE RESTORE ====================

  listBackups(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'backups:manage');
    const jobs = this.state.backupJobs.filter((b) => b.restaurantId === restaurantId);
    const notifications = this.state.notifications.filter((n) => n.restaurantId === restaurantId);
    return { jobs, notifications };
  }

  async createBackup(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'backups:manage');
    this.assertEntitlement(restaurantId, 'self_backups');
    const { job } = await buildTenantBackupArchive(this.state, this.storeManager.blobs, restaurantId, ctx.user.id, 'MANUAL');
    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'BACKUP_CREATED',
      targetType: 'BACKUP',
      targetId: job.id,
      metadata: { checksum: job.checksum, recordCount: job.recordCount },
    });
    this.persist();
    return job;
  }

  async downloadBackup(ctx: AuthContext, backupId: string): Promise<{ filename: string; buffer: Buffer }> {
    const { restaurantId, restaurant } = this.requireTenant(ctx, 'backups:manage');
    const job = this.state.backupJobs.find((b) => b.id === backupId && b.restaurantId === restaurantId);
    if (!job) {
      throw new DomainError('Backup not found or belongs to another restaurant.', 404, 'NOT_FOUND');
    }
    const buffer = await this.storeManager.blobs.get(backupBlobKey(job));
    if (!buffer) throw new DomainError('Backup archive data missing.', 404);
    return {
      filename: `rasoios-backup-${restaurant.slug}-${job.createdAt.slice(0, 10)}.zip`,
      buffer,
    };
  }

  async previewRestore(ctx: AuthContext, zipBase64: string) {
    const { restaurantId } = this.requireTenant(ctx, 'backups:manage');
    const { preview } = await parseAndVerifyBackupArchive(zipBase64, restaurantId);
    return preview;
  }

  async executeRestore(ctx: AuthContext, zipBase64: string) {
    const { restaurantId } = this.requireTenant(ctx, 'backups:manage');
    const res = await executeSafeTenantRestore(this.state, this.storeManager.blobs, restaurantId, ctx.user.id, zipBase64);
    this.persist();
    return res;
  }

  // ==================== TENANT SUBSCRIPTION SELF-SERVICE ====================

  getTenantSubscription(ctx: AuthContext) {
    const { restaurantId } = this.requireTenant(ctx, 'dashboard:read');
    const { sub, plan } = this.getSubscriptionAndPlan(restaurantId);
    const history = this.state.subscriptionHistory.filter((h) => h.restaurantId === restaurantId);
    const allPlans = this.state.plans.filter((p) => p.isActive);
    return { subscription: sub, plan, history, availablePlans: allPlans };
  }

  requestPlanChange(ctx: AuthContext, planId: string, billingCycle: BillingCycle) {
    const { restaurantId } = this.requireTenant(ctx, 'subscription:manage');
    const sub = this.state.subscriptions.find((s) => s.restaurantId === restaurantId);
    const targetPlan = this.state.plans.find((p) => p.id === planId && p.isActive);
    if (!sub || !targetPlan) throw new DomainError('Plan or subscription not found.', 404);

    const oldStatus = sub.status;
    sub.planId = targetPlan.id;
    sub.billingCycle = billingCycle;
    sub.status = targetPlan.isFree ? SubscriptionStatus.ACTIVE : SubscriptionStatus.PAST_DUE;
    sub.updatedAt = new Date().toISOString();

    this.state.subscriptionHistory.unshift({
      id: generateId(),
      restaurantId,
      subscriptionId: sub.id,
      event: 'PLAN_CHANGE_REQUESTED',
      fromStatus: oldStatus,
      toStatus: sub.status,
      planName: targetPlan.name,
      amountInr: billingCycle === BillingCycle.YEARLY ? targetPlan.yearlyInr : targetPlan.monthlyInr,
      notes: targetPlan.isFree
        ? 'Switched to Free plan.'
        : 'Plan change recorded; awaiting manual SaaS invoice confirmation from platform admin.',
      createdAt: new Date().toISOString(),
    });

    this.recordAudit({
      restaurantId,
      actorUserId: ctx.user.id,
      actorScope: 'TENANT',
      action: 'SUBSCRIPTION_PLAN_CHANGED',
      targetType: 'SUBSCRIPTION',
      targetId: sub.id,
      metadata: { targetPlan: targetPlan.code, billingCycle },
    });
    this.persist();
    return sub;
  }

  // ==================== SUPER ADMIN CONTROL PLANE ====================

  getSuperAdminClaimStatus() {
    const envConfigured = Boolean(process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSCODE);
    const hasPlatformAdminUser = this.state.users.some((u) => u.isPlatformAdmin);
    const isDeployed = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
    return {
      configured: envConfigured || Boolean(this.state.superAdminClaimedHash) || hasPlatformAdminUser,
      mode: envConfigured ? 'env' : isDeployed ? 'env-required' : 'first-run-claim',
    };
  }

  claimOrLoginSuperAdmin(emailInput: string, passcode: string) {
    const email = normalizeEmail(emailInput);
    const envEmail = process.env.SUPER_ADMIN_EMAIL ? normalizeEmail(process.env.SUPER_ADMIN_EMAIL) : null;
    const envPass = process.env.SUPER_ADMIN_PASSCODE || null;

    if (envEmail && envPass) {
      if (email !== envEmail || passcode !== envPass) {
        throw new DomainError('Invalid Super Admin credentials.', 401, 'INVALID_CREDENTIALS');
      }
    } else if (this.state.superAdminClaimedHash) {
      const adminUser = this.state.users.find((u) => u.isPlatformAdmin && u.normalizedEmail === email);
      if (!adminUser || !verifyPassword(passcode, this.state.superAdminClaimedHash)) {
        throw new DomainError('Invalid Super Admin credentials.', 401, 'INVALID_CREDENTIALS');
      }
    } else {
      // First-run claim is a local-development convenience only. On a deployed server anyone could
      // otherwise open /admin first and take over the platform, so require the env variables there.
      if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) {
        throw new DomainError(
          'Super Admin is not configured. Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSCODE in the server environment variables.',
          403,
          'SUPER_ADMIN_NOT_CONFIGURED'
        );
      }
      if (passcode.length < 8) {
        throw new DomainError('Initial Super Admin passcode must be at least 8 characters.', 400);
      }
      this.state.superAdminClaimedHash = hashPassword(passcode);
    }

    let adminUser = this.state.users.find((u) => u.normalizedEmail === email);
    const now = new Date().toISOString();
    if (!adminUser) {
      adminUser = {
        id: generateId(),
        normalizedEmail: email,
        name: 'Platform Super Admin',
        mobile: '',
        passwordHash: hashPassword(passcode),
        emailVerifiedAt: now,
        verificationToken: null,
        resetToken: null,
        resetTokenExpiresAt: null,
        isPlatformAdmin: true,
        createdAt: now,
      };
      this.state.users.push(adminUser);
    } else {
      adminUser.isPlatformAdmin = true;
    }

    const rawSessionToken = generateOpaqueToken(32);
    this.state.sessions.push({
      tokenHash: sha256Hex(rawSessionToken),
      userId: adminUser.id,
      activeRestaurantId: null,
      createdAt: now,
      expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });

    this.recordAudit({
      restaurantId: null,
      actorUserId: adminUser.id,
      actorScope: 'SUPER_ADMIN',
      action: 'SUPER_ADMIN_SIGNED_IN',
      targetType: 'PLATFORM',
      targetId: null,
      metadata: { email },
    });
    this.persist();

    return {
      sessionToken: rawSessionToken,
      user: this.toSafeUser(adminUser),
    };
  }

  requireSuperAdmin(ctx: AuthContext): User {
    if (!ctx.user.isPlatformAdmin) {
      throw new DomainError('Forbidden: Platform Super Admin privileges required.', 403, 'SUPER_ADMIN_ONLY');
    }
    return ctx.user;
  }

  getSuperAdminOverview(ctx: AuthContext) {
    this.requireSuperAdmin(ctx);

    // Explicitly NO unrestricted tenant operational orders/customers/bills returned!
    const restaurants = this.state.restaurants.map((r) => {
      const sub = this.state.subscriptions.find((s) => s.restaurantId === r.id);
      const plan = sub ? this.state.plans.find((p) => p.id === sub.planId) : null;
      const staffCount = this.state.memberships.filter((m) => m.restaurantId === r.id && m.isActive).length;
      const tableCount = this.state.tables.filter((t) => t.restaurantId === r.id).length;
      const daysSinceActive = Math.floor((Date.now() - new Date(r.lastActiveAt).getTime()) / 86400_000);
      return {
        id: r.id,
        name: r.name,
        slug: r.slug,
        city: r.city,
        state: r.state,
        businessEmail: r.businessEmail,
        status: r.status,
        createdAt: r.createdAt,
        lastActiveAt: r.lastActiveAt,
        daysSinceActive,
        staffCount,
        tableCount,
        subscriptionStatus: sub?.status ?? null,
        planName: plan?.name ?? null,
        trialEndsAt: sub?.trialEndsAt ?? null,
        renewsAt: sub?.renewsAt ?? null,
      };
    });

    const totalSaasRevenueInr = this.state.saasPayments.reduce((acc, p) => addInr(acc, p.amountInr), '0.00');
    const activeCount = restaurants.filter((r) => r.status === RestaurantStatus.ACTIVE).length;
    const trialingCount = restaurants.filter((r) => r.subscriptionStatus === SubscriptionStatus.TRIALING).length;
    const suspendedCount = restaurants.filter((r) => r.status === RestaurantStatus.SUSPENDED).length;

    return {
      kpis: {
        totalRestaurants: restaurants.length,
        activeCount,
        trialingCount,
        suspendedCount,
        totalSaasRevenueInr,
        openSupportCount: this.state.supportRequests.filter((s) => s.status !== 'RESOLVED').length,
      },
      restaurants,
      plans: this.state.plans,
      saasPayments: this.state.saasPayments,
      supportRequests: this.state.supportRequests,
      auditLogs: this.state.auditLogs.slice(0, 60),
      platformSettings: this.state.platformSettings,
    };
  }

  adminUpdateRestaurantStatus(ctx: AuthContext, restaurantId: string, status: RestaurantStatus, reason: string) {
    const admin = this.requireSuperAdmin(ctx);
    const restaurant = this.state.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) throw new DomainError('Restaurant not found.', 404);
    const oldStatus = restaurant.status;
    restaurant.status = status;

    const sub = this.state.subscriptions.find((s) => s.restaurantId === restaurantId);
    if (sub && status === RestaurantStatus.SUSPENDED) {
      sub.status = SubscriptionStatus.SUSPENDED;
    } else if (sub && status === RestaurantStatus.ACTIVE && sub.status === SubscriptionStatus.SUSPENDED) {
      sub.status = SubscriptionStatus.ACTIVE;
    }

    this.state.notifications.unshift({
      id: generateId(),
      restaurantId,
      title: `Workspace status updated to ${status}`,
      message: reason || `Platform administrator updated workspace status from ${oldStatus} to ${status}.`,
      category: 'SYSTEM',
      isRead: false,
      createdAt: new Date().toISOString(),
    });

    this.recordAudit({
      restaurantId,
      actorUserId: admin.id,
      actorScope: 'SUPER_ADMIN',
      action: 'RESTAURANT_STATUS_CHANGED',
      targetType: 'RESTAURANT',
      targetId: restaurantId,
      metadata: { oldStatus, newStatus: status, reason },
    });
    this.persist();
    return restaurant;
  }

  adminExtendTrial(ctx: AuthContext, restaurantId: string, extraDays: number) {
    const admin = this.requireSuperAdmin(ctx);
    const sub = this.state.subscriptions.find((s) => s.restaurantId === restaurantId);
    if (!sub) throw new DomainError('Subscription not found.', 404);
    const baseMs = sub.trialEndsAt ? Math.max(Date.now(), new Date(sub.trialEndsAt).getTime()) : Date.now();
    sub.status = SubscriptionStatus.TRIALING;
    sub.trialEndsAt = new Date(baseMs + extraDays * 86400_000).toISOString();
    sub.renewsAt = sub.trialEndsAt;
    sub.updatedAt = new Date().toISOString();

    this.state.subscriptionHistory.unshift({
      id: generateId(),
      restaurantId,
      subscriptionId: sub.id,
      event: 'TRIAL_EXTENDED_BY_ADMIN',
      fromStatus: sub.status,
      toStatus: SubscriptionStatus.TRIALING,
      planName: this.state.plans.find((p) => p.id === sub.planId)?.name ?? 'Plan',
      amountInr: '0.00',
      notes: `Super Admin extended trial by ${extraDays} days.`,
      createdAt: new Date().toISOString(),
    });

    this.recordAudit({
      restaurantId,
      actorUserId: admin.id,
      actorScope: 'SUPER_ADMIN',
      action: 'TRIAL_EXTENDED',
      targetType: 'SUBSCRIPTION',
      targetId: sub.id,
      metadata: { extraDays, trialEndsAt: sub.trialEndsAt },
    });
    this.persist();
    return sub;
  }

  adminManualActivateSubscription(
    ctx: AuthContext,
    restaurantId: string,
    planId: string,
    billingCycle: BillingCycle,
    amountInr: string,
    reference: string
  ) {
    const admin = this.requireSuperAdmin(ctx);
    const sub = this.state.subscriptions.find((s) => s.restaurantId === restaurantId);
    const plan = this.state.plans.find((p) => p.id === planId);
    if (!sub || !plan) throw new DomainError('Subscription or plan not found.', 404);

    const prevStatus = sub.status;
    sub.planId = plan.id;
    sub.billingCycle = billingCycle;
    sub.status = SubscriptionStatus.ACTIVE;
    const days = billingCycle === BillingCycle.YEARLY ? 365 : 30;
    sub.renewsAt = new Date(Date.now() + days * 86400_000).toISOString();
    sub.updatedAt = new Date().toISOString();

    const amt = new Decimal(amountInr).toFixed(2);
    this.state.saasPayments.unshift({
      id: generateId(),
      restaurantId,
      subscriptionId: sub.id,
      planName: plan.name,
      billingCycle,
      amountInr: amt,
      reference,
      recordedByUserId: admin.id,
      createdAt: new Date().toISOString(),
    });

    this.state.subscriptionHistory.unshift({
      id: generateId(),
      restaurantId,
      subscriptionId: sub.id,
      event: 'MANUAL_ACTIVATION',
      fromStatus: prevStatus,
      toStatus: SubscriptionStatus.ACTIVE,
      planName: plan.name,
      amountInr: amt,
      notes: `Manual SaaS payment recorded (${reference}).`,
      createdAt: new Date().toISOString(),
    });

    this.recordAudit({
      restaurantId,
      actorUserId: admin.id,
      actorScope: 'SUPER_ADMIN',
      action: 'SUBSCRIPTION_MANUALLY_ACTIVATED',
      targetType: 'SUBSCRIPTION',
      targetId: sub.id,
      metadata: { planCode: plan.code, billingCycle, amountInr: amt, reference },
    });
    this.persist();
    return sub;
  }

  adminSavePlan(ctx: AuthContext, planInput: Partial<SubscriptionPlan> & { id?: string }) {
    const admin = this.requireSuperAdmin(ctx);
    if (planInput.id) {
      const existing = this.state.plans.find((p) => p.id === planInput.id);
      if (!existing) throw new DomainError('Plan not found.', 404);
      if (planInput.name !== undefined) existing.name = planInput.name;
      if (planInput.tagline !== undefined) existing.tagline = planInput.tagline;
      if (planInput.monthlyInr !== undefined) existing.monthlyInr = new Decimal(planInput.monthlyInr).toFixed(2);
      if (planInput.yearlyInr !== undefined) existing.yearlyInr = new Decimal(planInput.yearlyInr).toFixed(2);
      if (planInput.trialDays !== undefined) existing.trialDays = Number(planInput.trialDays);
      if (planInput.isActive !== undefined) existing.isActive = Boolean(planInput.isActive);
      if (planInput.entitlements) existing.entitlements = planInput.entitlements;
      this.recordAudit({
        restaurantId: null,
        actorUserId: admin.id,
        actorScope: 'SUPER_ADMIN',
        action: 'PLAN_UPDATED',
        targetType: 'PLAN',
        targetId: existing.id,
        metadata: { code: existing.code },
      });
      this.persist();
      return existing;
    }

    const id = generateId();
    const newPlan: SubscriptionPlan = {
      id,
      code: (planInput.code || `PLAN_${Date.now()}`).toUpperCase(),
      name: planInput.name || 'Custom Plan',
      tagline: planInput.tagline || 'Custom hospitality tier',
      monthlyInr: new Decimal(planInput.monthlyInr || '1999').toFixed(2),
      yearlyInr: new Decimal(planInput.yearlyInr || '19990').toFixed(2),
      trialDays: Number(planInput.trialDays ?? 14),
      isFree: Boolean(planInput.isFree),
      isActive: true,
      entitlements: planInput.entitlements ?? [
        { id: generateId(), planId: id, featureKey: 'max_tables', label: 'Up to 30 Tables', limitValue: 30, isEnabled: true },
        { id: generateId(), planId: id, featureKey: 'max_staff', label: 'Up to 15 Staff Accounts', limitValue: 15, isEnabled: true },
        { id: generateId(), planId: id, featureKey: 'kds_realtime', label: 'Kitchen Display System', limitValue: null, isEnabled: true },
        { id: generateId(), planId: id, featureKey: 'self_backups', label: 'Self-Service Backups', limitValue: null, isEnabled: true },
      ],
    };
    this.state.plans.push(newPlan);
    this.recordAudit({
      restaurantId: null,
      actorUserId: admin.id,
      actorScope: 'SUPER_ADMIN',
      action: 'PLAN_CREATED',
      targetType: 'PLAN',
      targetId: newPlan.id,
      metadata: { code: newPlan.code },
    });
    this.persist();
    return newPlan;
  }

  adminSendNotification(ctx: AuthContext, restaurantId: string, title: string, message: string, category: 'BILLING' | 'INACTIVITY' | 'SYSTEM') {
    const admin = this.requireSuperAdmin(ctx);
    const r = this.state.restaurants.find((rest) => rest.id === restaurantId);
    if (!r) throw new DomainError('Restaurant not found.', 404);
    const notif = {
      id: generateId(),
      restaurantId,
      title,
      message,
      category,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.state.notifications.unshift(notif);
    this.recordAudit({
      restaurantId,
      actorUserId: admin.id,
      actorScope: 'SUPER_ADMIN',
      action: 'NOTIFICATION_SENT',
      targetType: 'RESTAURANT',
      targetId: restaurantId,
      metadata: { category, title },
    });
    this.persist();
    return notif;
  }

  adminControlledDeleteRestaurant(ctx: AuthContext, restaurantId: string, confirmSlug: string) {
    const admin = this.requireSuperAdmin(ctx);
    const r = this.state.restaurants.find((rest) => rest.id === restaurantId);
    if (!r) throw new DomainError('Restaurant not found.', 404);
    if (r.slug !== confirmSlug) {
      throw new DomainError('Confirmation slug mismatch. Deletion aborted.', 400);
    }
    // Controlled deletion: mark DELETED and clear operational records, while preserving trial_eligibility!
    r.status = RestaurantStatus.DELETED;
    this.state.categories = this.state.categories.filter((x) => x.restaurantId !== restaurantId);
    this.state.menuItems = this.state.menuItems.filter((x) => x.restaurantId !== restaurantId);
    this.state.tables = this.state.tables.filter((x) => x.restaurantId !== restaurantId);
    this.state.qrTokens = this.state.qrTokens.filter((x) => x.restaurantId !== restaurantId);
    this.state.orders = this.state.orders.filter((x) => x.restaurantId !== restaurantId);
    this.state.bills = this.state.bills.filter((x) => x.restaurantId !== restaurantId);
    this.state.payments = this.state.payments.filter((x) => x.restaurantId !== restaurantId);
    this.state.memberships = this.state.memberships.filter((x) => x.restaurantId !== restaurantId);

    this.recordAudit({
      restaurantId,
      actorUserId: admin.id,
      actorScope: 'SUPER_ADMIN',
      action: 'RESTAURANT_DELETED_CONTROLLED',
      targetType: 'RESTAURANT',
      targetId: restaurantId,
      metadata: { slug: confirmSlug, trialLedgerPreserved: true },
    });
    this.persist();
    return { deleted: true, trialLedgerPreserved: true };
  }
}

export const domainService = new DomainService();
