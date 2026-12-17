import { Menu as MenuIcon, Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Logo } from '../../components/Logo';
import { buttonClass, IconButton, Menu } from '../../components/ui';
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

const TITLES: Record<string, string> = { '/features': 'Features', '/pricing': 'Pricing', '/about': 'About', '/contact': 'Contact', '/terms': 'Terms', '/privacy': 'Privacy' };

export default function Site() {
  const { dark, toggle } = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    document.title = TITLES[pathname] ? `${TITLES[pathname]} | RasoiOS` : 'RasoiOS: QR ordering, kitchen and GST billing for restaurants';
  }, [pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
          <Link to="/" aria-label="RasoiOS home" className="flex"><Logo /></Link>
          <nav aria-label="Main" className="ml-8 hidden gap-6 md:flex">
            {LINKS.map((l) => <NavLink key={l.to} to={l.to} className="text-sm font-medium text-soft hover:text-ink aria-[current=page]:text-ink">{l.label}</NavLink>)}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <IconButton className="max-sm:hidden" label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
            <Link to="/login" className={buttonClass('ghost')}>Sign in</Link>
            <Link to="/register" className={buttonClass('primary', 'md', 'max-sm:hidden')}>Create account</Link>
            <div className="md:hidden">
              <Menu
                trigger={<IconButton label="Menu"><MenuIcon /></IconButton>}
                items={[...LINKS, { to: '/register', label: 'Create account' }].map((l) => ({ label: l.label, onSelect: () => void navigate(l.to) }))}
              />
            </div>
          </div>
        </div>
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
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-8 text-sm text-soft sm:px-6">
          <span className="mr-auto">RasoiOS, restaurant software for India</span>
          {[...LINKS, { to: '/terms', label: 'Terms' }, { to: '/privacy', label: 'Privacy' }].map((l) => <Link key={l.to} to={l.to} className="hover:text-ink">{l.label}</Link>)}
        </div>
      </footer>
    </div>
  );
}
