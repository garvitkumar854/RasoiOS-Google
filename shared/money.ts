/**
 * GST bill maths, used for on-screen previews. The database does the real calculation
 * (private.compute_totals) and tests/database.test.ts checks that both agree.
 * Works in paise (whole numbers) so there are no floating point errors.
 */
export interface TaxSettings {
  gst_enabled: boolean;
  cgst_percent: number;
  sgst_percent: number;
  service_charge_percent: number;
}

export interface Discount {
  discount_type: 'FIXED' | 'PERCENTAGE';
  discount_value: number;
  min_order: number;
  category_id: string | null;
}

export interface Totals {
  subtotal: number;
  discount: number;
  taxable: number;
  service_charge: number;
  cgst: number;
  sgst: number;
  total: number;
}

const paise = (rupees: number) => Math.round(Number(rupees) * 100);
const percentOf = (amount: number, percent: number) => Math.round((amount * paise(percent)) / 10_000);

export function billTotals(lines: { category_id: string; total: number }[], tax: TaxSettings, offer: Discount | null = null): Totals {
  const sum = (rows: typeof lines) => rows.reduce((acc, l) => acc + paise(l.total), 0);
  const subtotal = sum(lines);
  let discount = 0;
  if (offer && subtotal >= paise(offer.min_order)) {
    const eligible = sum(lines.filter((l) => !offer.category_id || l.category_id === offer.category_id));
    discount = offer.discount_type === 'FIXED' ? Math.min(eligible, paise(offer.discount_value)) : percentOf(eligible, offer.discount_value);
  }
  const taxable = subtotal - discount;
  const service = percentOf(taxable, tax.service_charge_percent);
  const cgst = tax.gst_enabled ? percentOf(taxable + service, tax.cgst_percent) : 0;
  const sgst = tax.gst_enabled ? percentOf(taxable + service, tax.sgst_percent) : 0;
  return {
    subtotal: subtotal / 100,
    discount: discount / 100,
    taxable: taxable / 100,
    service_charge: service / 100,
    cgst: cgst / 100,
    sgst: sgst / 100,
    total: (taxable + service + cgst + sgst) / 100,
  };
}

const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** ₹1,091.48, or ₹420 when there are no paise. */
export function inr(amount: number): string {
  return Number.isInteger(Number(amount)) ? whole.format(amount) : exact.format(amount);
}
