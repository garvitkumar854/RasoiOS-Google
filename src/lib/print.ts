import QRCode from 'qrcode';
import type { Bill, Order, Restaurant, RestaurantSettings } from '../../shared/types';
import { formatDateTime, inr } from './format';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Prints HTML from a hidden frame, so the app itself is never printed. */
function printHtml(css: string, body: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><meta charset="utf-8"><title>Print</title><style>*{box-sizing:border-box;margin:0}body{font-family:system-ui,sans-serif;color:#000}${css}</style>${body}`);
  doc.close();
  const images = [...doc.images].map((i) => i.decode().catch(() => {}));
  void Promise.all(images).then(() => {
    frame.contentWindow!.onafterprint = () => frame.remove();
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
  });
}

/** Opens any UPI app with the amount filled in. */
export const upiLink = (upiId: string, name: string, amount: number, note: string) =>
  `upi://pay?${new URLSearchParams({ pa: upiId, pn: name, am: amount.toFixed(2), cu: 'INR', tn: note })}`;

export async function printReceipt(bill: Bill, order: Pick<Order, 'items'>, restaurant: Restaurant, s: RestaurantSettings) {
  const row = (a: string, b: string, cls = '') => `<div class="r ${cls}"><span>${a}</span><span>${b}</span></div>`;
  const due = bill.total - bill.paid;
  const qr = s.upi_id && due > 0 ? await QRCode.toDataURL(upiLink(s.upi_id, restaurant.name, due, bill.bill_number), { margin: 1, width: 220 }) : '';
  printHtml(
    `@page{size:${s.receipt_width}mm auto;margin:0}body{width:${s.receipt_width}mm;padding:4mm;font-size:${s.receipt_width === 58 ? 11 : 12}px;line-height:1.4}
     h1{font-size:1.35em}.c{text-align:center}.r{display:flex;justify-content:space-between;gap:8px}.r span:last-child{white-space:nowrap}.s{font-size:.9em;padding-left:8px}
     hr{border:0;border-top:1px dashed #000;margin:6px 0}.t{font-weight:700;font-size:1.2em}img{width:34mm;display:block;margin:4px auto}`,
    `<div class="c"><h1>${esc(s.receipt_header || restaurant.name)}</h1><div>${esc([restaurant.address, restaurant.city, restaurant.postal_code].filter(Boolean).join(', '))}</div>
     <div>${esc(restaurant.phone)}</div>${restaurant.gstin ? `<div>GSTIN ${esc(restaurant.gstin)}</div>` : ''}</div><hr>
     ${row(`Invoice ${esc(bill.bill_number)}`, esc(formatDateTime(bill.created_at)))}${row(`Order ${esc(bill.order_number)}`, esc(bill.table_label))}<hr>
     ${order.items.map((i) => row(`${i.quantity} x ${esc(i.name)}`, inr(i.total)) + [i.variant, ...i.addons.map((a) => a.name)].filter(Boolean).map((x) => `<div class="s">${esc(x)}</div>`).join('')).join('')}<hr>
     ${row('Subtotal', inr(bill.subtotal))}${bill.discount ? row(`Discount ${esc(bill.offer_code)}`, `-${inr(bill.discount)}`) : ''}${bill.service_charge ? row('Service charge', inr(bill.service_charge)) : ''}
     ${bill.cgst ? row(`CGST ${bill.cgst_percent}%`, inr(bill.cgst)) : ''}${bill.sgst ? row(`SGST ${bill.sgst_percent}%`, inr(bill.sgst)) : ''}${row('Total', inr(bill.total), 't')}
     ${bill.status === 'PAID' ? '<div class="c">PAID</div>' : bill.paid ? row('Balance due', inr(due)) : ''}${qr ? `<img src="${qr}" alt=""><div class="c">Scan to pay by UPI</div>` : ''}<hr><div class="c">${esc(s.receipt_footer)}</div>`
  );
}

export const tableUrl = (slug: string, token: string) => `${location.origin}/r/${slug}/table/${token}`;

/** A4 sheet of table cards, six to a page. */
export async function printQrCards(restaurantName: string, slug: string, tables: { number: string; name: string; qr_token: string }[]) {
  const cards = await Promise.all(
    tables.map(async (t) => {
      const svg = await QRCode.toString(tableUrl(slug, t.qr_token), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
      return `<div class="card"><b>${esc(restaurantName)}</b>${svg}<h1>${esc(t.number)}</h1><div>${esc(t.name)}</div><small>Scan to see the menu and order</small></div>`;
    })
  );
  printHtml(
    `@page{size:A4;margin:10mm}body{display:grid;grid-template-columns:1fr 1fr;gap:6mm}.card{border:1px solid #bbb;border-radius:4mm;padding:6mm;text-align:center;height:85mm;break-inside:avoid;display:flex;flex-direction:column;align-items:center;justify-content:space-between}svg{width:42mm;height:42mm}h1{font-size:22px}`,
    cards.join('')
  );
}
