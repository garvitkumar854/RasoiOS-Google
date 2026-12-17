import { z } from 'zod';
import {
  BillingCycle,
  OrderStatus,
  PaymentMethod,
  SpiceLevel,
  StaffRole,
} from './types.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(180),
  mobile: z.string().trim().min(8).max(20),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const onboardingRestaurantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().default(''),
  businessEmail: z.string().trim().email(),
  contactNumber: z.string().trim().min(8).max(20),
  address: z.string().trim().min(4).max(250),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().min(4).max(16),
  country: z.string().trim().min(2).max(80).default('India'),
  gstin: z.string().trim().max(20).optional().default(''),
  logoDataUrl: z.string().max(500000).optional().default(''),
  planCode: z.string().trim().min(1).optional(),
  billingCycle: z.nativeEnum(BillingCycle).optional().default(BillingCycle.MONTHLY),
});

export const settingsUpdateSchema = z.object({
  restaurantName: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  businessEmail: z.string().trim().email().optional(),
  contactNumber: z.string().trim().min(8).max(20).optional(),
  address: z.string().trim().min(4).max(250).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  state: z.string().trim().min(2).max(80).optional(),
  postalCode: z.string().trim().min(4).max(16).optional(),
  gstin: z.string().trim().max(20).optional(),
  logoDataUrl: z.string().max(500000).optional(),
  timezone: z.string().trim().min(2).max(80).optional(),
  gstEnabled: z.boolean().optional(),
  cgstPercent: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  sgstPercent: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  serviceChargePercent: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  upiId: z.string().trim().max(120).optional(),
  upiQrDataUrl: z.string().max(500000).optional(),
  receiptHeader: z.string().trim().max(200).optional(),
  receiptFooter: z.string().trim().max(200).optional(),
  brandAccentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  requireGuestPhone: z.boolean().optional(),
  customerMenuNotice: z.string().trim().max(250).optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  hindiName: z.string().trim().max(80).optional().default(''),
  displayOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const menuItemSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  hindiName: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().max(400).optional().default(''),
  imageDataUrl: z.string().max(500000).optional().default(''),
  priceInr: z.string().regex(/^\d+(\.\d{1,2})?$/),
  isVeg: z.boolean().default(true),
  spiceLevel: z.nativeEnum(SpiceLevel).default(SpiceLevel.MEDIUM),
  isBestseller: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
  outOfStock: z.boolean().default(false),
  displayOrder: z.number().int().min(0).max(999).default(0),
  variants: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().trim().min(1).max(60),
        priceDeltaInr: z.string().regex(/^-?\d+(\.\d{1,2})?$/),
      })
    )
    .default([]),
  addons: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().trim().min(1).max(60),
        priceInr: z.string().regex(/^\d+(\.\d{1,2})?$/),
      })
    )
    .default([]),
});

export const diningAreaSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export const tableSchema = z.object({
  diningAreaId: z.string().min(1),
  tableNumber: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(60),
  capacity: z.number().int().min(1).max(30).default(4),
});

export const orderItemInputSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().min(1).max(50),
  variantId: z.string().nullable().optional().default(null),
  addonIds: z.array(z.string()).default([]),
  notes: z.string().trim().max(200).optional().default(''),
});

export const createOrderSchema = z.object({
  tableId: z.string().min(1).optional(),
  idempotencyKey: z.string().trim().min(6).max(120),
  guestName: z.string().trim().max(80).optional().default(''),
  guestPhone: z.string().trim().max(20).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  items: z.array(orderItemInputSchema).min(1).max(100),
});

export const updateOrderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
});

export const createBillSchema = z.object({
  orderId: z.string().min(1),
  offerCode: z.string().trim().max(40).nullable().optional().default(null),
});

export const recordPaymentSchema = z.object({
  billId: z.string().min(1),
  method: z.nativeEnum(PaymentMethod),
  amountInr: z.string().regex(/^\d+(\.\d{1,2})?$/),
  referenceId: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().max(200).optional().default(''),
  splitLegs: z
    .array(
      z.object({
        method: z.enum(['CASH', 'UPI', 'CARD']),
        amountInr: z.string().regex(/^\d+(\.\d{1,2})?$/),
        referenceId: z.string().trim().max(100).optional().default(''),
      })
    )
    .optional(),
});

export const offerSchema = z.object({
  code: z.string().trim().min(2).max(30).transform((s) => s.toUpperCase()),
  title: z.string().trim().min(2).max(100),
  discountType: z.enum(['FIXED', 'PERCENTAGE']),
  discountValue: z.string().regex(/^\d+(\.\d{1,2})?$/),
  minOrderInr: z.string().regex(/^\d+(\.\d{1,2})?$/).default('0.00'),
  applicableCategoryId: z.string().nullable().optional().default(null),
  startsAt: z.string().min(4),
  endsAt: z.string().min(4),
  isActive: z.boolean().default(true),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  mobile: z.string().trim().min(8).max(20),
  password: z.string().min(8).max(128),
  role: z.nativeEnum(StaffRole).refine((r) => r !== StaffRole.OWNER, {
    message: 'Cannot assign OWNER role via staff invite',
  }),
});

export const contactSupportSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(10).max(2000),
});
