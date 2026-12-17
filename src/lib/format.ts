import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export { inr } from '../../shared/money';

export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));

/** ₹12.9K, ₹4.2L: for tiles and chart axes. */
export function inrShort(n: number): string {
  if (n >= 1e7) return `₹${+(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `₹${+(n / 1e5).toFixed(1)}L`;
  if (n >= 1e4) return `₹${+(n / 1e3).toFixed(1)}K`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

export const formatDate = (v: string) => date.format(new Date(v));
export const formatDay = (v: string) => shortDate.format(new Date(v));
export const formatTime = (v: string) => time.format(new Date(v));
export const formatDateTime = (v: string) => `${shortDate.format(new Date(v))}, ${time.format(new Date(v))}`;

export function ago(v: string, now = Date.now()): string {
  const min = Math.floor((now - new Date(v).getTime()) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

export const daysUntil = (v: string) => Math.ceil((new Date(v).getTime() - Date.now()) / 86_400_000);

/** plural(1, 'order') is '1 order', plural(2, 'order') is '2 orders'. */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const bytes = (n: number) => (n >= 1 << 20 ? `${+(n / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Today's date in a timezone, as YYYY-MM-DD. */
export const dayIn = (timezone: string, offset = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(Date.now() + offset * 86_400_000));

/** The exact moment a calendar day (YYYY-MM-DD) starts in a timezone. */
export function dayStart(day: string, timezone: string, offset = 0): Date {
  const utc = Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000;
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short', timeStyle: 'medium' }).format(utc);
  return new Date(2 * utc - Date.parse(`${local.replace(' ', 'T')}Z`));
}
