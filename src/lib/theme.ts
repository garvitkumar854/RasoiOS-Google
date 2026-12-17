import { useEffect, useSyncExternalStore } from 'react';

const isDark = () => document.documentElement.classList.contains('dark');
const subscribe = (changed: () => void) => {
  addEventListener('theme', changed);
  return () => removeEventListener('theme', changed);
};

/** index.html applies the saved choice before the first paint. */
export const useTheme = () => ({
  dark: useSyncExternalStore(subscribe, isDark),
  toggle() {
    localStorage.setItem('theme', isDark() ? 'light' : 'dark');
    document.documentElement.classList.toggle('dark');
    dispatchEvent(new Event('theme'));
  },
});

/** Black or white text, whichever can be read on a colour. */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#1a1816' : '#ffffff';
}

/** Uses a restaurant's own colour on its QR menu, shifted where needed so text stays readable. */
export function useBrandColor(hex: string | undefined) {
  const { dark } = useTheme();
  useEffect(() => {
    if (!hex) return;
    const root = document.documentElement.style;
    const pale = readableOn(hex) !== '#ffffff';
    const brand = dark ? `color-mix(in oklab, ${hex} 55%, white)` : pale ? `color-mix(in oklab, ${hex} 60%, black)` : hex;
    const vars = { '--brand': brand, '--brand-strong': `color-mix(in oklab, ${brand} 85%, ${dark ? 'white' : 'black'})`, '--brand-tint': `color-mix(in oklab, ${hex} 12%, var(--surface))`, '--on-brand': dark ? '#1a1816' : '#ffffff' };
    Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
    return () => Object.keys(vars).forEach((k) => root.removeProperty(k));
  }, [hex, dark]);
}
