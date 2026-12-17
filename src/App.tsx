import React, { Suspense, lazy, useEffect, useState } from 'react';
import { apiRequest } from './lib/api';
import { RouterProvider, useRouter } from './lib/router';
import { ThemeProvider } from './lib/theme';
import { ForgotPasswordPage, LoginPage, MePayload, OnboardingPage, RegisterPage } from './pages/AuthPages';
import { PublicSite } from './pages/PublicSite';

// Heavy screens are loaded only when visited (keeps the first page load small).
const CustomerQrPage = lazy(() => import('./pages/CustomerQrPage').then((m) => ({ default: m.CustomerQrPage })));
const RestaurantShell = lazy(() => import('./pages/RestaurantShell').then((m) => ({ default: m.RestaurantShell })));
const SuperAdminPage = lazy(() => import('./pages/SuperAdminPage').then((m) => ({ default: m.SuperAdminPage })));

function PageLoading() {
  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex items-center justify-center text-sm text-[#635D56] dark:text-[#A8A096]">
      Loading...
    </div>
  );
}

function AppRoutes() {
  const { pathname, navigate } = useRouter();
  const [me, setMe] = useState<MePayload | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    apiRequest<MePayload>('/auth/me')
      .then((res) => setMe(res))
      .catch(() => setMe(null))
      .finally(() => setAuthChecked(true));
  }, []);

  // Customer QR route: /r/:slug/table/:token
  const qrMatch = pathname.match(/^\/r\/([^/]+)\/table\/([^/]+)$/);
  if (qrMatch) {
    return <CustomerQrPage slug={decodeURIComponent(qrMatch[1])} token={decodeURIComponent(qrMatch[2])} />;
  }

  // Super Admin routes
  if (pathname.startsWith('/admin')) {
    return <SuperAdminPage route={pathname} />;
  }

  // Auth & Onboarding routes
  if (pathname === '/register') {
    return <RegisterPage onAuthenticated={(nextMe) => setMe(nextMe)} />;
  }
  if (pathname === '/login') {
    return <LoginPage onAuthenticated={(nextMe) => setMe(nextMe)} />;
  }
  if (pathname === '/forgot-password') {
    return <ForgotPasswordPage />;
  }
  if (pathname === '/onboarding') {
    if (!authChecked) return null;
    if (!me) {
      navigate('/login', true);
      return null;
    }
    return <OnboardingPage me={me} onOnboarded={(nextMe) => setMe(nextMe)} />;
  }

  // Authenticated Restaurant Workspace routes
  if (pathname.startsWith('/app')) {
    if (!authChecked) {
      return (
        <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex items-center justify-center text-sm text-[#635D56] dark:text-[#A8A096]">
          Loading workspace...
        </div>
      );
    }
    if (!me) {
      return <LoginPage onAuthenticated={(nextMe) => setMe(nextMe)} />;
    }
    return <RestaurantShell route={pathname} me={me} onMeChange={setMe} />;
  }

  // Public Marketing Website routes
  const publicRoutes = ['/', '/features', '/pricing', '/about', '/contact', '/terms', '/privacy'];
  return <PublicSite route={publicRoutes.includes(pathname) ? pathname : '/'} />;
}

export default function App() {
  return (
    <ThemeProvider>
      <RouterProvider>
        <Suspense fallback={<PageLoading />}>
          <AppRoutes />
        </Suspense>
      </RouterProvider>
    </ThemeProvider>
  );
}
