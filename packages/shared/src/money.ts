import { Decimal } from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export interface BillLineInput {
  categoryId: string;
  unitPriceInr: string;
  addonsTotalInr?: string;
  quantity: number;
}

export interface DiscountInput {
  discountType: 'FIXED' | 'PERCENTAGE';
  discountValue: string;
  minOrderInr: string;
  applicableCategoryId: string | null;
}

export interface TaxSettingsInput {
  gstEnabled: boolean;
  cgstPercent: string;
  sgstPercent: string;
  serviceChargePercent: string;
}

export interface BillCalculationResult {
  subtotalInr: string;
  discountInr: string;
  taxableAmountInr: string;
  serviceChargeInr: string;
  cgstInr: string;
  sgstInr: string;
  totalPayableInr: string;
}

export function toDecimalString(value: Decimal.Value): string {
  return new Decimal(value).toFixed(2);
}

export function addInr(a: Decimal.Value, b: Decimal.Value): string {
  return new Decimal(a).plus(new Decimal(b)).toFixed(2);
}

export function subtractInr(a: Decimal.Value, b: Decimal.Value): string {
  return Decimal.max(new Decimal(0), new Decimal(a).minus(new Decimal(b))).toFixed(2);
}

export function calculateLineTotalInr(
  baseUnitInr: Decimal.Value,
  variantDeltaInr: Decimal.Value,
  addonsTotalInr: Decimal.Value,
  quantity: number
): { unitPriceInr: string; lineTotalInr: string } {
  const unit = new Decimal(baseUnitInr)
    .plus(new Decimal(variantDeltaInr))
    .plus(new Decimal(addonsTotalInr));
  const total = unit.times(new Decimal(quantity));
  return {
    unitPriceInr: unit.toFixed(2),
    lineTotalInr: total.toFixed(2),
  };
}

export function calculateBillTotals(
  lines: BillLineInput[],
  taxSettings: TaxSettingsInput,
  discount: DiscountInput | null
): BillCalculationResult {
  let subtotal = new Decimal(0);
  let eligibleSubtotal = new Decimal(0);

  for (const line of lines) {
    const lineUnit = new Decimal(line.unitPriceInr).plus(new Decimal(line.addonsTotalInr ?? '0'));
    const lineTotal = lineUnit.times(new Decimal(line.quantity));
    subtotal = subtotal.plus(lineTotal);
    if (!discount?.applicableCategoryId || discount.applicableCategoryId === line.categoryId) {
      eligibleSubtotal = eligibleSubtotal.plus(lineTotal);
    }
  }

  let discountAmount = new Decimal(0);
  if (discount && subtotal.gte(new Decimal(discount.minOrderInr))) {
    if (discount.discountType === 'FIXED') {
      discountAmount = Decimal.min(eligibleSubtotal, new Decimal(discount.discountValue));
    } else {
      discountAmount = eligibleSubtotal
        .times(new Decimal(discount.discountValue))
        .div(100);
    }
  }

  const taxableAmount = Decimal.max(new Decimal(0), subtotal.minus(discountAmount));

  const serviceCharge = taxableAmount
    .times(new Decimal(taxSettings.serviceChargePercent || '0'))
    .div(100);

  const taxBase = taxableAmount.plus(serviceCharge);

  const cgst = taxSettings.gstEnabled
    ? taxBase.times(new Decimal(taxSettings.cgstPercent || '0')).div(100)
    : new Decimal(0);
  const sgst = taxSettings.gstEnabled
    ? taxBase.times(new Decimal(taxSettings.sgstPercent || '0')).div(100)
    : new Decimal(0);

  const totalPayable = taxBase.plus(cgst).plus(sgst);

  return {
    subtotalInr: subtotal.toFixed(2),
    discountInr: discountAmount.toFixed(2),
    taxableAmountInr: taxableAmount.toFixed(2),
    serviceChargeInr: serviceCharge.toFixed(2),
    cgstInr: cgst.toFixed(2),
    sgstInr: sgst.toFixed(2),
    totalPayableInr: totalPayable.toFixed(2),
  };
}

export function formatInr(amount: string | number): string {
  const num = Number(amount);
  if (Number.isNaN(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}
