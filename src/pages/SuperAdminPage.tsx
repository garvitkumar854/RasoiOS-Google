import React, { useEffect, useState } from 'react';
import { formatInr } from '../../packages/shared/src/money';
import { AuditLog, BillingCycle, RestaurantStatus, SaasPaymentRecord, SubscriptionPlan, SupportRequest } from '../../packages/shared/src/types';
import { AlertBanner, Button, ConfirmDialog, Input, Modal, Panel, Select, StatusLabel, ThemeToggleButton } from '../components/ui';
import { apiRequest, setInMemoryToken } from '../lib/api';
import { Link, useRouter } from '../lib/router';

interface AdminOverview {
  kpis: {
    totalRestaurants: number;
    activeCount: number;
    trialingCount: number;
    suspendedCount: number;
    totalSaasRevenueInr: string;
    openSupportCount: number;
  };
  restaurants: {
    id: string;
    name: string;
    slug: string;
    city: string;
    state: string;
    businessEmail: string;
    status: RestaurantStatus;
    createdAt: string;
    lastActiveAt: string;
    daysSinceActive: number;
    staffCount: number;
    tableCount: number;
    subscriptionStatus: string | null;
    planName: string | null;
    trialEndsAt: string | null;
    renewsAt: string | null;
  }[];
  plans: SubscriptionPlan[];
  saasPayments: SaasPaymentRecord[];
  supportRequests: SupportRequest[];
  auditLogs: AuditLog[];
  platformSettings: {
    platformName: string;
    defaultTrialDays: number;
    inactivityReminderDays: number;
    allowFreePlan: boolean;
    supportEmail: string;
  };
}

export function SuperAdminPage({ route }: { route: string }) {
  const { navigate } = useRouter();
  const [claimStatus, setClaimStatus] = useState<{ configured: boolean; mode: string } | null>(null);
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Dialog states
  const [trialTarget, setTrialTarget] = useState<string | null>(null);
  const [extraDays, setExtraDays] = useState('7');
  const [activateTarget, setActivateTarget] = useState<string | null>(null);
  const [activateForm, setActivateForm] = useState({ planId: '', billingCycle: BillingCycle.MONTHLY, amountInr: '1499.00', reference: '' });
  const [notifyTarget, setNotifyTarget] = useState<string | null>(null);
  const [notifyForm, setNotifyForm] = useState({ title: 'Workspace Activity Reminder', message: 'Your dining workspace has been quiet lately. Let us know if your team needs onboarding support.', category: 'INACTIVITY' });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; slug: string } | null>(null);
  const [confirmSlug, setConfirmSlug] = useState('');
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planForm, setPlanForm] = useState({ code: '', name: '', tagline: '', monthlyInr: '2499.00', yearlyInr: '24990.00', trialDays: '14' });

  async function loadOverview() {
    try {
      const data = await apiRequest<AdminOverview>('/admin/overview');
      setOverview(data);
      if (!activateForm.planId && data.plans[0]) {
        setActivateForm((f) => ({ ...f, planId: data.plans[0].id }));
      }
    } catch {
      setOverview(null);
    }
  }

  useEffect(() => {
    apiRequest<{ configured: boolean; mode: string }>('/admin/claim-status')
      .then(setClaimStatus)
      .catch(() => {});
    loadOverview();
  }, []);

  async function handleAdminAuth(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiRequest<{ sessionToken: string }>('/admin/auth', {
        method: 'POST',
        body: { email, passcode },
      });
      setInMemoryToken(res.sessionToken);
      await loadOverview();
      navigate('/admin/dashboard');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Authentication failed');
    }
  }

  if (!overview) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex flex-col justify-center px-6 py-12">
        <div className="max-w-md w-full mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <Link href="/" className="font-display text-lg font-bold">RasoiOS Super Admin</Link>
            <ThemeToggleButton />
          </div>
          <Panel className="p-6 space-y-4">
            <h1 className="font-display text-xl font-bold">
              {claimStatus?.configured ? 'Super Admin Sign In' : 'First-Run Super Admin Setup'}
            </h1>
            <p className="text-xs text-[#635D56] dark:text-[#A8A096]">
              {claimStatus?.configured
                ? 'Sign in with your platform Super Admin credentials. Tenant orders and customer PII are restricted by design.'
                : 'No Super Admin passcode is set yet. Claim this console by choosing an admin email and passcode (min 8 chars).'}
            </p>
            {err && <AlertBanner tone="error" message={err} />}
            <form onSubmit={handleAdminAuth} className="space-y-4">
              <Input label="Super Admin Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <Input label="Passcode" type="password" minLength={8} required value={passcode} onChange={(e) => setPasscode(e.target.value)} />
              <Button type="submit" className="w-full">
                {claimStatus?.configured ? 'Access Super Admin Console' : 'Claim & Initialize Super Admin'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full text-xs text-[#635D56] dark:text-[#A8A096]"
                onClick={() => {
                  setEmail('admin@rasoios.in');
                  setPasscode('AdminPass@2026');
                }}
              >
                Auto-fill Suggested Admin Credentials
              </Button>
            </form>
          </Panel>
        </div>
      </div>
    );
  }

  const section = route.replace('/admin/', '') || 'dashboard';
  const filteredRestaurants = overview.restaurants.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.city.toLowerCase().includes(search.toLowerCase()) ||
      r.businessEmail.toLowerCase().includes(search.toLowerCase())
  );

  const navItems = [
    ['dashboard', 'Overview'],
    ['restaurants', 'Restaurants'],
    ['plans', 'Plans & Entitlements'],
    ['revenue', 'SaaS Revenue'],
    ['support', 'Support'],
    ['audit-logs', 'Audit Logs'],
    ['settings', 'Platform Settings'],
  ];

  return (
    <div className="min-h-screen flex bg-[#FAF9F7] dark:bg-[#121110] text-[#1A1816] dark:text-[#F5F2ED]">
      <aside className="w-60 shrink-0 border-r border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917] p-4 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="px-2">
            <div className="font-display text-base font-bold">RasoiOS Admin</div>
            <div className="text-xs text-[#635D56] dark:text-[#A8A096]">Platform Governance</div>
          </div>
          <nav className="space-y-1">
            {navItems.map(([key, label]) => (
              <Link
                key={key}
                href={`/admin/${key}`}
                className={`block px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  section === key
                    ? 'bg-[#F3F0EB] dark:bg-[#24211E] text-[#C2410C] dark:text-[#EA580C]'
                    : 'text-[#635D56] dark:text-[#A8A096] hover:text-[#1A1816] dark:hover:text-[#F5F2ED]'
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-between">
          <ThemeToggleButton />
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await apiRequest('/auth/logout', { method: 'POST' });
              setInMemoryToken(null);
              setOverview(null);
              navigate('/');
            }}
          >
            Sign Out
          </Button>
        </div>
      </aside>

      <main className="flex-1 p-6 lg:p-8 space-y-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-4">
          <div>
            <h1 className="font-display text-2xl font-bold capitalize">{section.replace('-', ' ')}</h1>
            <p className="text-xs text-[#635D56] dark:text-[#A8A096]">
              Scoped to platform accounts, plans, trials, and audit trails. Restaurant operational orders remain strictly private.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={loadOverview}>Refresh</Button>
        </div>

        {msg && <AlertBanner tone="success" message={msg} onDismiss={() => setMsg(null)} />}
        {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

        {(section === 'dashboard' || section === 'overview') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              ['Registered Tenants', String(overview.kpis.totalRestaurants)],
              ['Active Workspaces', String(overview.kpis.activeCount)],
              ['Active Trials', String(overview.kpis.trialingCount)],
              ['Suspended', String(overview.kpis.suspendedCount)],
              ['SaaS Revenue (INR)', formatInr(overview.kpis.totalSaasRevenueInr)],
            ].map(([label, val]) => (
              <Panel key={label} className="p-4">
                <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{label}</div>
                <div className="font-mono-tabular text-2xl font-bold mt-1">{val}</div>
              </Panel>
            ))}
          </div>
        )}

        {(section === 'restaurants' || section === 'dashboard' || section === 'subscriptions' || section === 'trials' || section === 'activity') && (
          <Panel className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Registered Restaurant Workspaces</h2>
              <input
                type="search"
                placeholder="Search name, city, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#121110] text-sm w-64"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                  <tr>
                    <th className="py-2.5 pr-4">Restaurant</th>
                    <th className="py-2.5 pr-4">Plan & Status</th>
                    <th className="py-2.5 pr-4 text-right">Tables / Staff</th>
                    <th className="py-2.5 pr-4 text-right">Inactive Days</th>
                    <th className="py-2.5 text-right">Governance Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                  {filteredRestaurants.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{r.name}</div>
                        <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                          {r.city}, {r.state} · {r.businessEmail}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div>{r.planName || 'None'}</div>
                        <StatusLabel tone={r.status === 'ACTIVE' ? 'success' : 'danger'}>
                          {r.status} · {r.subscriptionStatus}
                        </StatusLabel>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular">
                        {r.tableCount} / {r.staffCount}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular">{r.daysSinceActive}d</td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          <Button size="sm" variant="secondary" onClick={() => setTrialTarget(r.id)}>Extend Trial</Button>
                          <Button size="sm" variant="secondary" onClick={() => setActivateTarget(r.id)}>Activate Plan</Button>
                          <Button size="sm" variant="ghost" onClick={() => setNotifyTarget(r.id)}>Remind</Button>
                          {r.status === RestaurantStatus.ACTIVE ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={async () => {
                                await apiRequest(`/admin/restaurants/${r.id}/status`, {
                                  method: 'PATCH',
                                  body: { status: RestaurantStatus.SUSPENDED, reason: 'Administrative suspension' },
                                });
                                setMsg(`Suspended ${r.name}`);
                                loadOverview();
                              }}
                            >
                              Suspend
                            </Button>
                          ) : r.status === RestaurantStatus.SUSPENDED ? (
                            <Button
                              size="sm"
                              onClick={async () => {
                                await apiRequest(`/admin/restaurants/${r.id}/status`, {
                                  method: 'PATCH',
                                  body: { status: RestaurantStatus.ACTIVE, reason: 'Reactivated by Super Admin' },
                                });
                                setMsg(`Reactivated ${r.name}`);
                                loadOverview();
                              }}
                            >
                              Reactivate
                            </Button>
                          ) : null}
                          {r.status !== RestaurantStatus.DELETED && (
                            <Button size="sm" variant="ghost" onClick={() => setDeleteTarget({ id: r.id, slug: r.slug })}>
                              Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {section === 'plans' && (
          <Panel className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Configurable Subscription Plans & Entitlements</h2>
              <Button size="sm" onClick={() => setPlanModalOpen(true)}>Create Plan</Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.plans.map((p) => (
                <div key={p.id} className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold">{p.name} ({p.code})</div>
                    <span className="font-mono-tabular text-xs">{formatInr(p.monthlyInr)}/mo · {formatInr(p.yearlyInr)}/yr</span>
                  </div>
                  <div className="text-xs text-[#635D56] dark:text-[#A8A096]">Trial: {p.trialDays} days</div>
                  <ul className="text-xs space-y-1 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                    {p.entitlements.map((e) => (
                      <li key={e.id}>
                        {e.label} ({e.featureKey}: {e.isEnabled ? e.limitValue ?? 'Enabled' : 'Disabled'})
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Panel>
        )}

        {section === 'revenue' && (
          <Panel className="p-5 space-y-4">
            <h2 className="text-base font-semibold">SaaS Subscription Payment Ledger (Isolated from Restaurant Customer Payments)</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <tr>
                  <th className="py-2">Plan</th>
                  <th className="py-2">Cycle</th>
                  <th className="py-2">Reference</th>
                  <th className="py-2 text-right">Amount INR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                {overview.saasPayments.map((sp) => (
                  <tr key={sp.id}>
                    <td className="py-2.5">{sp.planName}</td>
                    <td className="py-2.5">{sp.billingCycle}</td>
                    <td className="py-2.5 font-mono-tabular text-xs">{sp.reference}</td>
                    <td className="py-2.5 text-right font-mono-tabular">{formatInr(sp.amountInr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}

        {section === 'support' && (
          <Panel className="p-5 space-y-4">
            <h2 className="text-base font-semibold">Support Requests</h2>
            {overview.supportRequests.length === 0 ? (
              <p className="text-sm text-[#635D56] dark:text-[#A8A096]">No open support inquiries.</p>
            ) : (
              <div className="space-y-3">
                {overview.supportRequests.map((s) => (
                  <div key={s.id} className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] flex justify-between gap-4">
                    <div>
                      <div className="font-medium">{s.subject}</div>
                      <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{s.name} · {s.email} · {s.status}</div>
                      <p className="text-sm mt-1">{s.message}</p>
                    </div>
                    {s.status !== 'RESOLVED' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await apiRequest(`/admin/support/${s.id}`, { method: 'PATCH', body: { status: 'RESOLVED' } });
                          loadOverview();
                        }}
                      >
                        Resolve
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}

        {section === 'audit-logs' && (
          <Panel className="p-5 space-y-4">
            <h2 className="text-base font-semibold">Immutable Platform Audit Logs</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                  <tr>
                    <th className="py-2">Timestamp</th>
                    <th className="py-2">Scope</th>
                    <th className="py-2">Action</th>
                    <th className="py-2">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                  {overview.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 font-mono-tabular">{log.createdAt.slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2">{log.actorScope}</td>
                      <td className="py-2 font-medium">{log.action}</td>
                      <td className="py-2 font-mono-tabular">{log.targetType} {log.targetId?.slice(0, 12) || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {section === 'settings' && (
          <Panel className="p-5 space-y-4 max-w-lg">
            <h2 className="text-base font-semibold">Platform Policy Settings</h2>
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                await apiRequest('/admin/settings', {
                  method: 'PATCH',
                  body: {
                    defaultTrialDays: Number(fd.get('defaultTrialDays')),
                    inactivityReminderDays: Number(fd.get('inactivityReminderDays')),
                    supportEmail: String(fd.get('supportEmail')),
                  },
                });
                setMsg('Platform settings saved');
                loadOverview();
              }}
            >
              <Input name="defaultTrialDays" label="Default Trial Days" type="number" defaultValue={overview.platformSettings.defaultTrialDays} />
              <Input name="inactivityReminderDays" label="Staged Inactivity Reminder Threshold (Days)" type="number" defaultValue={overview.platformSettings.inactivityReminderDays} />
              <Input name="supportEmail" label="Platform Support Email" type="email" defaultValue={overview.platformSettings.supportEmail} />
              <Button type="submit">Save Policies</Button>
            </form>
          </Panel>
        )}
      </main>

      {/* Modals */}
      <Modal open={Boolean(trialTarget)} title="Extend Restaurant Trial" onClose={() => setTrialTarget(null)}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!trialTarget) return;
            await apiRequest(`/admin/restaurants/${trialTarget}/extend-trial`, {
              method: 'POST',
              body: { extraDays: Number(extraDays) },
            });
            setTrialTarget(null);
            setMsg(`Trial extended by ${extraDays} days.`);
            loadOverview();
          }}
        >
          <Input label="Additional Trial Days" type="number" min={1} max={90} value={extraDays} onChange={(e) => setExtraDays(e.target.value)} />
          <Button type="submit" className="w-full">Apply Trial Extension</Button>
        </form>
      </Modal>

      <Modal open={Boolean(activateTarget)} title="Manual Subscription Activation" onClose={() => setActivateTarget(null)}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!activateTarget) return;
            await apiRequest(`/admin/restaurants/${activateTarget}/activate-subscription`, {
              method: 'POST',
              body: activateForm,
            });
            setActivateTarget(null);
            setMsg('Subscription manually activated and SaaS payment logged.');
            loadOverview();
          }}
        >
          <Select label="Plan" value={activateForm.planId} onChange={(e) => setActivateForm({ ...activateForm, planId: e.target.value })}>
            {overview.plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name} (₹{p.monthlyInr}/mo)</option>
            ))}
          </Select>
          <Select label="Cycle" value={activateForm.billingCycle} onChange={(e) => setActivateForm({ ...activateForm, billingCycle: e.target.value as BillingCycle })}>
            <option value={BillingCycle.MONTHLY}>Monthly</option>
            <option value={BillingCycle.YEARLY}>Yearly</option>
          </Select>
          <Input label="Amount Received (INR)" value={activateForm.amountInr} onChange={(e) => setActivateForm({ ...activateForm, amountInr: e.target.value })} />
          <Input label="Payment Reference (NEFT/UPI)" required value={activateForm.reference} onChange={(e) => setActivateForm({ ...activateForm, reference: e.target.value })} />
          <Button type="submit" className="w-full">Record SaaS Payment & Activate</Button>
        </form>
      </Modal>

      <Modal open={Boolean(notifyTarget)} title="Send Staged Notification" onClose={() => setNotifyTarget(null)}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!notifyTarget) return;
            await apiRequest(`/admin/restaurants/${notifyTarget}/notify`, {
              method: 'POST',
              body: notifyForm,
            });
            setNotifyTarget(null);
            setMsg('Notification dispatched to restaurant workspace.');
          }}
        >
          <Input label="Title" required value={notifyForm.title} onChange={(e) => setNotifyForm({ ...notifyForm, title: e.target.value })} />
          <Input label="Message" required value={notifyForm.message} onChange={(e) => setNotifyForm({ ...notifyForm, message: e.target.value })} />
          <Button type="submit" className="w-full">Send Notification</Button>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} title="Controlled Account Deletion" onClose={() => setDeleteTarget(null)}>
        <div className="space-y-4">
          <p className="text-sm text-[#635D56] dark:text-[#A8A096]">
            Deleting workspace <span className="font-mono-tabular font-semibold">{deleteTarget?.slug}</span> clears operational data while preserving the trial-eligibility ledger. Type the slug to confirm.
          </p>
          <Input label="Confirm Workspace Slug" value={confirmSlug} onChange={(e) => setConfirmSlug(e.target.value)} />
          <Button
            variant="danger"
            className="w-full"
            onClick={async () => {
              if (!deleteTarget) return;
              try {
                await apiRequest(`/admin/restaurants/${deleteTarget.id}`, {
                  method: 'DELETE',
                  body: { confirmSlug },
                });
                setDeleteTarget(null);
                setConfirmSlug('');
                setMsg('Workspace safely deleted.');
                loadOverview();
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'Deletion failed');
              }
            }}
          >
            Execute Controlled Deletion
          </Button>
        </div>
      </Modal>

      <Modal open={planModalOpen} title="Create Subscription Plan" onClose={() => setPlanModalOpen(false)}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            await apiRequest('/admin/plans', { method: 'POST', body: planForm });
            setPlanModalOpen(false);
            setMsg('Subscription plan created.');
            loadOverview();
          }}
        >
          <Input label="Plan Code" required placeholder="PREMIUM" value={planForm.code} onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })} />
          <Input label="Display Name" required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
          <Input label="Tagline" required value={planForm.tagline} onChange={(e) => setPlanForm({ ...planForm, tagline: e.target.value })} />
          <div className="grid grid-cols-3 gap-3">
            <Input label="Monthly INR" value={planForm.monthlyInr} onChange={(e) => setPlanForm({ ...planForm, monthlyInr: e.target.value })} />
            <Input label="Yearly INR" value={planForm.yearlyInr} onChange={(e) => setPlanForm({ ...planForm, yearlyInr: e.target.value })} />
            <Input label="Trial Days" type="number" value={planForm.trialDays} onChange={(e) => setPlanForm({ ...planForm, trialDays: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Save Plan</Button>
        </form>
      </Modal>
    </div>
  );
}
