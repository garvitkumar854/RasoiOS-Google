import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import { ArrowRight, Menu as MenuIcon, Moon, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { Logo } from '../../components/Logo';
import { buttonClass, IconButton } from '../../components/ui';
import { cn } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import Contact from './Contact';
import Home from './Home';
import { About, Features, Privacy, Terms } from './Pages';
import Pricing from './Pricing';

const LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

const FOOTER = [
  { title: 'Product', links: [{ to: '/features', label: 'Features' }, { to: '/pricing', label: 'Pricing' }, { to: '/register', label: 'Create account' }, { to: '/login', label: 'Sign in' }] },
  { title: 'Company', links: [{ to: '/about', label: 'About' }, { to: '/contact', label: 'Contact' }] },
  { title: 'Legal', links: [{ to: '/terms', label: 'Terms' }, { to: '/privacy', label: 'Privacy' }] },
];

const TITLES: Record<string, string> = { '/features': 'Features', '/pricing': 'Pricing', '/about': 'About', '/contact': 'Contact', '/terms': 'Terms', '/privacy': 'Privacy' };

export default function Site() {
  const { dark, toggle } = useTheme();
  const { pathname, hash } = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    document.title = TITLES[pathname] ? `${TITLES[pathname]} | RasoiOS` : 'RasoiOS: QR ordering, kitchen and GST billing for restaurants';
    setOpen(false);
    if (!hash) window.scrollTo({ top: 0 });
  }, [pathname, hash]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className={cn('sticky top-0 z-30 border-b border-transparent transition-[background-color,border-color,box-shadow] duration-300', (scrolled || open) && 'border-line bg-canvas/80 shadow-xs backdrop-blur-xl')}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
          <Link to="/" aria-label="RasoiOS home" className="flex"><Logo /></Link>
          <nav aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} className="rounded-full px-3.5 py-1.5 text-sm font-medium text-soft transition-colors hover:bg-sunken hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:text-ink">
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <IconButton className="max-sm:hidden" label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
            <Link to="/login" className={buttonClass('ghost', 'md', 'max-sm:hidden')}>Sign in</Link>
            <Link to="/register" className={buttonClass('primary', 'md')}>Start free</Link>
            <IconButton className="md:hidden" label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <MenuIcon />}</IconButton>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="animate-up border-t px-4 pt-2 pb-5 md:hidden">
            {[...LINKS, { to: '/login', label: 'Sign in' }].map((l) => (
              <NavLink key={l.to} to={l.to} className="flex items-center justify-between rounded-xl px-3 py-3 text-base font-medium hover:bg-sunken aria-[current=page]:text-brand">
                {l.label} <ArrowRight className="size-4 text-soft" />
              </NavLink>
            ))}
            <button onClick={toggle} className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-base font-medium hover:bg-sunken">
              {dark ? 'Light theme' : 'Dark theme'} {dark ? <Sun className="size-4 text-soft" /> : <Moon className="size-4 text-soft" />}
            </button>
          </nav>
        )}
      </header>
      <main className="flex-1">
        <Routes>
          <Route index element={<Home />} />
          <Route path="features" element={<Features />} />
          <Route path="pricing" element={<Pricing />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          <Route path="terms" element={<Terms />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="border-t bg-surface/60">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm text-soft">QR ordering, a live kitchen and GST billing for restaurants in India. One flat price, no commission.</p>
          </div>
          {FOOTER.map((c) => (
            <div key={c.title}>
              <h2 className="text-sm font-semibold">{c.title}</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-soft">
                {c.links.map((l) => <li key={l.to}><Link to={l.to} className="transition-colors hover:text-ink">{l.label}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t">
          <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-soft sm:px-6">© {new Date().getFullYear()} RasoiOS. Made in India.</p>
        </div>
      </footer>
    </div>
  );
}
