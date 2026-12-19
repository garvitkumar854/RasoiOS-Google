import QRCode from 'qrcode';
import type { QrDesign } from '../../shared/types';
import { mediaUrl } from './media';
import { printHtml, tableUrl } from './print';

/** Printed table cards. One generator makes both the preview and the A4 sheets, so they always match. */
export const TEMPLATES = [
  { id: 'classic', name: 'Classic', note: 'Clean white card', premium: false },
  { id: 'minimal', name: 'Minimal', note: 'Black and white, saves ink', premium: false },
  { id: 'bold', name: 'Bold', note: 'Your colour across the top', premium: true },
  { id: 'elegant', name: 'Elegant', note: 'Dark card with a fine frame', premium: true },
  { id: 'tent', name: 'Table tent', note: 'Fold in half to stand it up', premium: true },
  { id: 'sticker', name: 'Round sticker', note: 'Stick it on the table top', premium: true },
] as const;

export type TemplateId = (typeof TEMPLATES)[number]['id'];

export interface CardTable {
  number: string;
  name: string;
  qr_token: string;
}

export interface CardBrand {
  restaurant: string;
  slug: string;
  logo_path: string | null;
  brand_color: string;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const templateOf = (d: QrDesign): TemplateId => (TEMPLATES.some((t) => t.id === d.template) ? (d.template as TemplateId) : 'classic');

const PER_PAGE: Record<TemplateId, number> = { classic: 4, minimal: 4, bold: 4, elegant: 4, tent: 2, sticker: 6 };

/** Card sizes in millimetres, used for the preview. */
export const CARD_SIZE: Record<TemplateId, [number, number]> = { classic: [92, 135], minimal: [92, 135], bold: [92, 135], elegant: [92, 135], tent: [92, 277], sticker: [80, 80] };

function styles(color: string) {
  return `
  @page{size:A4;margin:10mm}
  *{box-sizing:border-box;margin:0}
  body{font-family:'Plus Jakarta Sans Variable','Inter Variable',system-ui,sans-serif;color:#1c1917;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .page{display:grid;grid-template-columns:repeat(2,auto);justify-content:center;align-content:start;gap:6mm;break-after:page}
  .page:last-child{break-after:auto}
  .card{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;text-align:center;break-inside:avoid}
  .qr svg{display:block;width:100%;height:100%}
  .logo{object-fit:cover}
  .wifi{font-size:7.5pt;line-height:1.4}
  .wifi b{font-weight:700}

  .classic{width:92mm;height:135mm;border:.3mm solid #d6d3d1;border-radius:5mm;padding:8mm 7mm 7mm;justify-content:space-between;background:#fff}
  .classic .top{display:flex;flex-direction:column;align-items:center;gap:2mm}
  .classic .logo{width:13mm;height:13mm;border-radius:3.5mm}
  .classic .name{font-weight:800;font-size:13pt;letter-spacing:-.01em}
  .classic .head{font-weight:700;font-size:11pt;color:${color}}
  .classic .qr{width:54mm;height:54mm;padding:3mm;border:.3mm solid #e7e5e4;border-radius:3.5mm}
  .classic .label{font-size:7pt;letter-spacing:.25em;text-transform:uppercase;color:#78716c}
  .classic .num{font-size:26pt;font-weight:800;line-height:1.05}
  .classic .note{font-size:8pt;color:#57534e;max-width:70mm}

  .minimal{width:92mm;height:135mm;border-top:1.4mm solid #000;border-bottom:1.4mm solid #000;padding:7mm 6mm;justify-content:space-between;background:#fff;color:#000}
  .minimal .row{width:100%;display:flex;justify-content:space-between;align-items:baseline;font-size:8pt;letter-spacing:.18em;text-transform:uppercase}
  .minimal .num{font-size:22pt;font-weight:800;letter-spacing:0}
  .minimal .qr{width:66mm;height:66mm}
  .minimal .head{font-size:12pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
  .minimal .note{font-size:8pt}

  .bold{width:92mm;height:135mm;border-radius:5mm;background:#fff;border:.3mm solid #e7e5e4;justify-content:space-between;padding-bottom:7mm}
  .bold .band{width:100%;height:40mm;background:${color};background-image:radial-gradient(circle at 20% 0%,rgba(255,255,255,.28),transparent 55%);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:6mm;gap:1.5mm}
  .bold .logo{width:12mm;height:12mm;border-radius:3mm;border:.6mm solid rgba(255,255,255,.85)}
  .bold .name{font-weight:800;font-size:12pt}
  .bold .qr{width:52mm;height:52mm;padding:3mm;margin-top:-14mm;background:#fff;border-radius:4mm;box-shadow:0 1mm 4mm rgba(0,0,0,.12)}
  .bold .head{font-weight:800;font-size:12pt;color:${color}}
  .bold .num{display:inline-block;background:${color};color:#fff;border-radius:99mm;padding:1.2mm 5mm;font-weight:800;font-size:13pt}
  .bold .note{font-size:8pt;color:#57534e;max-width:72mm}

  .elegant{width:92mm;height:135mm;border-radius:4mm;background:#1c1917;color:#f5f5f4;justify-content:space-between;padding:10mm 8mm}
  .elegant::before{content:'';position:absolute;inset:3.5mm;border:.35mm solid ${color};border-radius:2.5mm}
  .elegant .name{font-family:'Instrument Serif',Georgia,serif;font-size:19pt;line-height:1.1}
  .elegant .logo{width:12mm;height:12mm;border-radius:99mm;margin-bottom:2mm}
  .elegant .head{font-size:7.5pt;letter-spacing:.3em;text-transform:uppercase;color:${color};font-weight:700}
  .elegant .qr{width:50mm;height:50mm;padding:3mm;background:#fff;border-radius:3mm}
  .elegant .num{font-family:'Instrument Serif',Georgia,serif;font-size:24pt}
  .elegant .note{font-size:7.5pt;color:#d6d3d1}

  .tent{width:92mm;height:277mm;border:.3mm solid #d6d3d1;border-radius:4mm;background:#fff}
  .tent .half{height:50%;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3mm;padding:6mm}
  .tent .half:first-child{transform:rotate(180deg)}
  .tent .fold{position:absolute;left:0;right:0;top:50%;border-top:.3mm dashed #a8a29e}
  .tent .fold span{position:absolute;right:3mm;top:-3mm;font-size:6pt;background:#fff;padding:0 1mm;color:#a8a29e}
  .tent .name{font-weight:800;font-size:12pt}
  .tent .logo{width:11mm;height:11mm;border-radius:3mm}
  .tent .head{font-weight:700;font-size:10.5pt;color:${color}}
  .tent .qr{width:50mm;height:50mm}
  .tent .num{font-size:20pt;font-weight:800}

  .page.stickers{gap:10mm 14mm}
  .sticker{width:80mm;height:80mm;border-radius:50%;border:2.6mm solid ${color};background:#fff;justify-content:center;gap:1.5mm}
  .sticker .head{font-size:7.5pt;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:${color}}
  .sticker .qr{width:40mm;height:40mm}
  .sticker .num{font-size:12pt;font-weight:800}
  .sticker .name{font-size:6.5pt;color:#57534e;max-width:46mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  `;
}

/** The inside of one card. */
function card(t: TemplateId, svg: string, x: CardTable, b: CardBrand, d: QrDesign) {
  const head = esc(d.headline?.trim() || 'Scan to order');
  const note = esc(d.note?.trim() || 'See the menu, order and pay from your phone');
  const logo = d.show_logo !== false && b.logo_path ? `<img class="logo" src="${esc(mediaUrl(b.logo_path))}" alt="">` : '';
  const name = esc(b.restaurant);
  const number = esc(x.number);
  const wifi = d.wifi_name?.trim() ? `<div class="wifi">Wi-Fi <b>${esc(d.wifi_name)}</b>${d.wifi_password?.trim() ? ` · Password <b>${esc(d.wifi_password)}</b>` : ''}</div>` : '';
  const qr = `<div class="qr">${svg}</div>`;
  switch (t) {
    case 'minimal':
      return `<div class="row"><span>${name}</span><span class="num">${number}</span></div>${qr}<div><div class="head">${head}</div><div class="note">${note}</div>${wifi}</div>`;
    case 'bold':
      return `<div class="band">${logo}<div class="name">${name}</div></div>${qr}<div class="head">${head}</div><div><span class="num">Table ${number}</span></div><div class="note">${note}</div>${wifi}`;
    case 'elegant':
      return `<div style="display:flex;flex-direction:column;align-items:center">${logo}<div class="name">${name}</div></div><div class="head">${head}</div>${qr}<div><div class="num">Table ${number}</div><div class="note">${note}</div>${wifi}</div>`;
    case 'tent': {
      const half = `<div class="half">${logo}<div class="name">${name}</div><div class="head">${head}</div>${qr}<div class="num">Table ${number}</div>${wifi}</div>`;
      return `${half}<div class="fold"><span>fold</span></div>${half}`;
    }
    case 'sticker':
      return `<div class="head">${head}</div>${qr}<div class="num">Table ${number}</div><div class="name">${name}</div>`;
    default:
      return `<div class="top">${logo}<div class="name">${name}</div><div class="head">${head}</div></div>${qr}<div><div class="label">Table</div><div class="num">${number}</div>${x.name ? `<div class="note">${esc(x.name)}</div>` : ''}</div><div class="note">${note}</div>${wifi}`;
  }
}

async function svgFor(b: CardBrand, x: CardTable) {
  return QRCode.toString(tableUrl(b.slug, x.qr_token), { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff00' } });
}

const colorOf = (d: QrDesign, b: CardBrand) => (/^#[0-9a-f]{6}$/i.test(d.color ?? '') ? d.color! : /^#[0-9a-f]{6}$/i.test(b.brand_color) ? b.brand_color : '#C2410C');

/** One card on a plain background, for the preview frame. */
export async function previewHtml(d: QrDesign, b: CardBrand, x: CardTable, zoom: number) {
  const t = templateOf(d);
  return `<!doctype html><meta charset="utf-8"><style>${fontFaces()}${styles(colorOf(d, b))}:root{color-scheme:light}html,body{height:100%;background:transparent}body{display:grid;place-items:center;overflow:hidden}.wrap{zoom:${zoom}}</style><div class="wrap"><div class="card ${t}">${card(t, await svgFor(b, x), x, b, d)}</div></div>`;
}

/** A4 sheets with every chosen table, ready for the print dialog (or "Save as PDF"). */
export async function printCards(d: QrDesign, b: CardBrand, tables: CardTable[]) {
  const t = templateOf(d);
  const cards = await Promise.all(tables.map(async (x) => `<div class="card ${t}">${card(t, await svgFor(b, x), x, b, d)}</div>`));
  const pages: string[] = [];
  for (let i = 0; i < cards.length; i += PER_PAGE[t]) pages.push(`<section class="page${t === 'sticker' ? ' stickers' : ''}">${cards.slice(i, i + PER_PAGE[t]).join('')}</section>`);
  await printHtml(fontFaces() + styles(colorOf(d, b)), pages.join(''));
}

/** The app's own fonts, so printed cards use them too. */
function fontFaces() {
  return [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules];
      } catch {
        return [];
      }
    })
    .filter((r) => r instanceof CSSFontFaceRule && /Plus Jakarta|Inter Variable|Instrument Serif/.test(r.cssText) && /latin/.test(r.cssText) && !/latin-ext|cyrillic|greek|vietnamese/.test(r.cssText))
    .map((r) => r.cssText)
    .join('');
}
