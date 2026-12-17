import { Component, lazy, ReactNode, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { Button, Empty, Spinner } from './components/ui';
import { SessionProvider, useSession } from './lib/session';
import { isConfigured } from './lib/supabase';

// Each area loads only when it is opened, so a guest scanning a QR code never downloads the staff app.
const Site = lazy(() => import('./features/public/Site'));
const GuestMenu = lazy(() => import('./features/guest/GuestMenu'));
const Login = lazy(() => import('./features/auth/Login'));
const Register = lazy(() => import('./features/auth/Register'));
const Onboarding = lazy(() => import('./features/auth/Onboarding'));
const ChangePassword = lazy(() => import('./features/auth/ChangePassword'));
const Waiting = lazy(() => import('./features/auth/Waiting'));
const Shell = lazy(() => import('./features/workspace/Shell'));
const Admin = lazy(() => import('./features/admin/Admin'));

class ErrorBoundary extends Component<{ children: ReactNode; path: string }, { failed: boolean; path: string }> {
  state = { failed: false, path: this.props.path };
  static getDerivedStateFromError = () => ({ failed: true });
  static getDerivedStateFromProps = (props: { path: string }, state: { path: string }) => (props.path === state.path ? null : { failed: false, path: props.path });
  componentDidCatch(error: Error) {
    console.error(error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-lg p-6 pt-24">
        <Empty title="This page could not be opened" action={<Button onClick={() => location.reload()}>Reload</Button>}>
          RasoiOS may have just been updated. Reloading usually fixes this. Your data is safe.
        </Empty>
      </div>
    );
  }
}

/** Sends people to sign in, to the waiting page or to a new password before anything else. */
function SignedIn() {
  const { loading, me, error, signOut } = useSession();
  const { pathname } = useLocation();
  if (loading) return <Spinner />;
  if (error)
    return (
      <div className="mx-auto max-w-lg p-6 pt-24">
        <Empty
          title="RasoiOS could not be reached"
          action={
            <div className="flex gap-2">
              <Button onClick={() => location.reload()}>Try again</Button>
              <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
            </div>
          }
        >
          {error.message}
        </Empty>
      </div>
    );
  if (!me) return <Navigate to="/login" state={{ from: pathname }} replace />;
  if (me.profile.status !== 'ACTIVE') return <Waiting />;
  if (me.profile.must_change_password) return <ChangePassword />;
  return <Outlet />;
}

function WorkspaceGate() {
  const { me, workspace } = useSession();
  if (!workspace) return <Navigate to={me?.is_admin ? '/admin' : '/onboarding'} replace />;
  return <Shell key={workspace.restaurant_id} />;
}

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    // The website and the guest menu set their own titles.
    if (/^\/(app|admin|login|register|onboarding)/.test(pathname)) {
      const page = pathname.split('/').filter(Boolean).pop()!.replace('-', ' ');
      document.title = `${page[0].toUpperCase()}${page.slice(1)} | RasoiOS`;
    }
  }, [pathname]);
  if (!isConfigured)
    return (
      <div className="mx-auto max-w-lg p-6 pt-24">
        <Empty title="RasoiOS is not connected to a database yet">Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then restart or redeploy. See docs/SETUP.md.</Empty>
      </div>
    );
  return (
    <ErrorBoundary path={pathname}>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/r/:slug/table/:token" element={<GuestMenu />} />
          <Route element={<SessionProvider><Outlet /></SessionProvider>}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route element={<SignedIn />}>
              <Route path="/onboarding" element={<Onboarding />} />
              <Route path="/app/*" element={<WorkspaceGate />} />
              <Route path="/admin/*" element={<Admin />} />
            </Route>
          </Route>
          <Route path="/*" element={<Site />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
