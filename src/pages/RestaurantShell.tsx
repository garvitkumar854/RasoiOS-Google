import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Button, ThemeToggleButton } from '../components/ui';
import { apiRequest, setInMemoryToken } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import { MePayload } from './AuthPages';
import {
  BackupsView,
  BillingAndPaymentsView,
  CustomersView,
  OffersView,
  ReportsView,
  SettingsAndSubscriptionView,
  StaffView,
} from './workspace/FinanceAndAdminViews';
import { DashboardView, MenuManagementView, TablesAndQrView } from './workspace/OperationsViews';
import { KitchenDisplayView, OrdersListView, WaiterPosView } from './workspace/PosAndKdsViews';

const NAV_ITEMS: { route: string; label: string; permission: string }[] = [
  { route: '/app/dashboard', label: 'Dashboard', permission: 'dashboard:read' },
  { route: '/app/pos', label: 'Waiter POS', permission: 'orders:create' },
  { route: '/app/kitchen', label: 'Kitchen Display', permission: 'orders:read' },
  { route: '/app/orders', label: 'Orders', permission: 'orders:read' },
  { route: '/app/menu', label: 'Menu & Categories', permission: 'menu:read' },
  { route: '/app/tables', label: 'Tables & QR Codes', permission: 'tables:read' },
  { route: '/app/billing', label: 'Billing & Payments', permission: 'billing:read' },
  { route: '/app/offers', label: 'Discounts & Offers', permission: 'offers:read' },
  { route: '/app/customers', label: 'Customers', permission: 'orders:read' },
  { route: '/app/staff', label: 'Staff & Roles', permission: 'staff:read' },
  { route: '/app/reports', label: 'Reports & CSV', permission: 'reports:read' },
  { route: '/app/backups', label: 'Backups & Restore', permission: 'backups:manage' },
  { route: '/app/settings', label: 'Settings', permission: 'settings:write' },
  { route: '/app/subscription', label: 'Subscription', permission: 'dashboard:read' },
];

export function RestaurantShell({
  route,
  me,
  onMeChange,
}: {
  route: string;
  me: MePayload;
  onMeChange: (next: MePayload | null) => void;
}) {
  const { navigate } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const active = me.activeWorkspace;
  if (!active) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917] space-y-4">
          <h1 className="font-display text-xl font-bold">Complete Restaurant Onboarding</h1>
          <p className="text-sm text-[#635D56] dark:text-[#A8A096]">
            Your account does not belong to an active restaurant workspace yet.
          </p>
          <Button onClick={() => navigate('/onboarding')}>Create Restaurant Workspace</Button>
        </div>
      </div>
    );
  }

  const allowedNav = NAV_ITEMS.filter((item) => active.permissions.includes(item.permission));

  function renderView() {
    switch (route) {
      case '/app/dashboard':
        return <DashboardView />;
      case '/app/menu':
      case '/app/categories':
        return <MenuManagementView />;
      case '/app/tables':
        return <TablesAndQrView />;
      case '/app/pos':
        return <WaiterPosView />;
      case '/app/orders':
        return <OrdersListView />;
      case '/app/kitchen':
        return <KitchenDisplayView />;
      case '/app/billing':
      case '/app/payments':
        return <BillingAndPaymentsView />;
      case '/app/offers':
        return <OffersView />;
      case '/app/customers':
        return <CustomersView />;
      case '/app/staff':
        return <StaffView />;
      case '/app/reports':
        return <ReportsView />;
      case '/app/backups':
        return <BackupsView />;
      case '/app/settings':
        return <SettingsAndSubscriptionView mode="settings" />;
      case '/app/subscription':
        return <SettingsAndSubscriptionView mode="subscription" />;
      default:
        return <DashboardView />;
    }
  }

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between p-4">
      <div className="space-y-5">
        <div className="px-2 space-y-1">
          <Link href="/" className="font-display text-sm font-bold text-[#C2410C] dark:text-[#EA580C]">
            RasoiOS
          </Link>
          {me.memberships.length > 1 ? (
            <select
              value={active.restaurantId}
              onChange={async (e) => {
                const next = await apiRequest<MePayload>('/auth/switch-workspace', {
                  method: 'POST',
                  body: { restaurantId: e.target.value },
                });
                onMeChange(next);
              }}
              className="w-full h-9 px-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110] text-sm font-semibold"
            >
              {me.memberships.map((m) => (
                <option key={m.restaurantId} value={m.restaurantId}>{m.restaurantName}</option>
              ))}
            </select>
          ) : (
            <div className="text-base font-bold truncate">{active.restaurantName}</div>
          )}
          <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
            {me.user.name} · {active.role}
          </div>
        </div>

        <nav className="space-y-0.5">
          {allowedNav.map((item) => (
            <Link
              key={item.route}
              href={item.route}
              onClick={() => setMobileOpen(false)}
              className={`block px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                route === item.route
                  ? 'bg-[#F3F0EB] dark:bg-[#24211E] text-[#C2410C] dark:text-[#EA580C]'
                  : 'text-[#635D56] dark:text-[#A8A096] hover:text-[#1A1816] dark:hover:text-[#F5F2ED]'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-between gap-2">
        <ThemeToggleButton />
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await apiRequest('/auth/logout', { method: 'POST' });
            setInMemoryToken(null);
            onMeChange(null);
            navigate('/');
          }}
        >
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF9F7] dark:bg-[#121110] text-[#1A1816] dark:text-[#F5F2ED]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#1B1917] border-r border-[#E5E0D8] dark:border-[#2E2A26] h-full overflow-y-auto">
            <div className="flex justify-end p-2">
              <button type="button" onClick={() => setMobileOpen(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-white/80 dark:bg-[#1B1917]/80 backdrop-blur-sm px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-[#635D56] dark:text-[#A8A096] truncate">
              {active.restaurantName} / <span className="text-[#1A1816] dark:text-[#F5F2ED] font-medium">{route.replace('/app/', '')}</span>
            </div>
          </div>
          <div className="text-xs text-[#635D56] dark:text-[#A8A096] whitespace-nowrap">
            Plan: {active.planName} · {active.subscriptionStatus}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">{renderView()}</main>
      </div>
    </div>
  );
}
