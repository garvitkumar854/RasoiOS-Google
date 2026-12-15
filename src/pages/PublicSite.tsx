import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, ChefHat, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { formatInr } from '../../packages/shared/src/money';
import { SubscriptionPlan } from '../../packages/shared/src/types';
import { AlertBanner, Button, Input, Panel, ThemeToggleButton } from '../components/ui';
import { apiRequest } from '../lib/api';
import { Link, useRouter } from '../lib/router';

function PublicHeader() {
  const { navigate } = useRouter();
  return (
    <header className="border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7]/90 dark:bg-[#121110]/90 backdrop-blur-sm sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="font-display text-lg font-bold tracking-tight text-[#1A1816] dark:text-[#F5F2ED] whitespace-nowrap shrink-0">
          RasoiOS
        </Link>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#635D56] dark:text-[#A8A096]">
          <Link href="/features" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED] transition-colors whitespace-nowrap shrink-0">
            Features
          </Link>
          <Link href="/pricing" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED] transition-colors whitespace-nowrap shrink-0">
            Pricing
          </Link>
          <Link href="/about" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED] transition-colors whitespace-nowrap shrink-0">
            About
          </Link>
          <Link href="/contact" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED] transition-colors whitespace-nowrap shrink-0">
            Contact
          </Link>
          <Link href="/login" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED] transition-colors whitespace-nowrap shrink-0">
            Sign in
          </Link>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <Link href="/login" className="md:hidden text-sm font-medium text-[#635D56] dark:text-[#A8A096] hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">
            Sign in
          </Link>
          <Button size="sm" onClick={() => navigate('/register')}>
            Start Free Trial
          </Button>
        </div>
      </div>
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F3F0EB]/60 dark:bg-[#1B1917] mt-20">
      <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
        <div className="space-y-3">
          <div className="font-display text-base font-bold text-[#1A1816] dark:text-[#F5F2ED]">RasoiOS</div>
          <p className="text-[#635D56] dark:text-[#A8A096] leading-relaxed">
            Multi-tenant restaurant operating software built for Indian dining rooms, kitchens, and GST billing.
          </p>
          <div className="pt-1 flex items-center gap-3">
            <ThemeToggleButton />
            <span className="text-xs text-[#635D56] dark:text-[#A8A096]">Appearance mode</span>
          </div>
        </div>
        <div className="space-y-2">
          <div className="font-medium text-[#1A1816] dark:text-[#F5F2ED]">Platform</div>
          <div className="flex flex-col gap-1.5 text-[#635D56] dark:text-[#A8A096]">
            <Link href="/features" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Features</Link>
            <Link href="/pricing" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Pricing</Link>
            <Link href="/register" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Create Workspace</Link>
            <Link href="/r/spice-courtyard/table/sc-t01-live-token-8821" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Live QR Menu Demo</Link>
          </div>
        </div>
        <div className="space-y-2">
          <div className="font-medium text-[#1A1816] dark:text-[#F5F2ED]">Company</div>
          <div className="flex flex-col gap-1.5 text-[#635D56] dark:text-[#A8A096]">
            <Link href="/about" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">About</Link>
            <Link href="/contact" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Contact</Link>
            <Link href="/admin/login" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Super Admin Console</Link>
          </div>
        </div>
        <div className="space-y-2">
          <div className="font-medium text-[#1A1816] dark:text-[#F5F2ED]">Legal & Security</div>
          <div className="flex flex-col gap-1.5 text-[#635D56] dark:text-[#A8A096]">
            <Link href="/terms" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Terms of Service</Link>
            <Link href="/privacy" className="hover:text-[#1A1816] dark:hover:text-[#F5F2ED]">Privacy Policy</Link>
          </div>
        </div>
      </div>
      <div className="border-t border-[#E5E0D8] dark:border-[#2E2A26] py-5 px-6 max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-[#635D56] dark:text-[#A8A096]">
        <span>© {new Date().getFullYear()} RasoiOS Hospitality Systems</span>
        <span>Built for INR · GST · Asia/Kolkata</span>
      </div>
    </footer>
  );
}

export function PublicSite({ route }: { route: string }) {
  const { navigate } = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [contactForm, setContactForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [contactErr, setContactErr] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ plans: SubscriptionPlan[] }>('/public/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});
  }, []);

  async function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    setContactErr(null);
    setContactMsg(null);
    try {
      await apiRequest('/public/contact', { method: 'POST', body: contactForm });
      setContactMsg('Your inquiry has been logged for our onboarding team.');
      setContactForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setContactErr(err instanceof Error ? err.message : 'Unable to send message');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] dark:bg-[#121110] text-[#1A1816] dark:text-[#F5F2ED]">
      <PublicHeader />
      <main className="flex-1">
        {route === '/' && (
          <>
            {/* Hero Section */}
            <section className="max-w-6xl mx-auto px-6 pt-16 pb-14 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
                <div className="text-xs font-medium text-[#635D56] dark:text-[#A8A096] flex items-center gap-2">
                  <span>Multi-Tenant Restaurant OS</span>
                  <span aria-hidden="true">·</span>
                  <span>INR & GST Ready</span>
                  <span aria-hidden="true">·</span>
                  <span>Zero Payment Commission</span>
                </div>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-balance">
                  One isolated workspace for every dining room, kitchen, and GST counter.
                </h1>
                <p className="text-base sm:text-lg text-[#635D56] dark:text-[#A8A096] max-w-xl leading-relaxed">
                  Launch table QR ordering, Waiter POS, real-time Kitchen Display tickets, decimal-safe GST billing, and downloadable self-service backups in minutes.
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <Button size="lg" onClick={() => navigate('/register')}>
                    Create Restaurant Workspace
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                  <Button variant="secondary" size="lg" onClick={() => navigate('/login')}>
                    Explore Live Demo Accounts
                  </Button>
                </div>
              </div>

              {/* Operational Preview Card */}
              <div className="lg:col-span-5 flex">
                <Panel className="w-full p-6 flex flex-col justify-between bg-white dark:bg-[#1B1917]">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-3">
                      <span className="text-sm font-semibold">Live Dining Workflow</span>
                      <span className="text-xs font-mono-tabular text-[#635D56] dark:text-[#A8A096]">IST · Asia/Kolkata</span>
                    </div>
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110]">
                        <div className="flex items-center justify-between text-xs text-[#635D56] dark:text-[#A8A096]">
                          <span>01. Opaque Table QR Scan</span>
                          <span className="font-mono-tabular">T-01</span>
                        </div>
                        <div className="mt-1 text-sm font-medium">Guest orders Charcoal Paneer Tikka + 3 Garlic Naan</div>
                      </div>
                      <div className="p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110]">
                        <div className="flex items-center justify-between text-xs text-[#635D56] dark:text-[#A8A096]">
                          <span>02. Real-Time KDS Ticket</span>
                          <span className="font-mono-tabular text-[#B45309] dark:text-[#F59E0B]">Preparing</span>
                        </div>
                        <div className="mt-1 text-sm font-medium">Kitchen stream updates without page refresh</div>
                      </div>
                      <div className="p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110]">
                        <div className="flex items-center justify-between text-xs text-[#635D56] dark:text-[#A8A096]">
                          <span>03. Server-Side GST & UPI Verify</span>
                          <span className="font-mono-tabular text-[#15803D] dark:text-[#22C55E]">₹1,091.48</span>
                        </div>
                        <div className="mt-1 text-sm font-medium">CGST 2.5% + SGST 2.5% · Staff confirms merchant UPI</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-between text-xs text-[#635D56] dark:text-[#A8A096]">
                    <span>Try guest table view</span>
                    <Link href="/r/spice-courtyard/table/sc-t01-live-token-8821" className="font-medium text-[#C2410C] dark:text-[#EA580C] hover:underline">
                      Open Table T-01 QR Menu
                    </Link>
                  </div>
                </Panel>
              </div>
            </section>

            {/* Asymmetric Capabilities Bento */}
            <section className="max-w-6xl mx-auto px-6 py-12 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
              <div className="max-w-2xl space-y-2 mb-10">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  Built for real multi-restaurant operations
                </h2>
                <p className="text-sm sm:text-base text-[#635D56] dark:text-[#A8A096]">
                  Every restaurant receives an independent workspace backed by database-enforced tenant isolation and self-service recovery.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Panel className="md:col-span-2 p-6 space-y-3">
                  <QrCode className="w-5 h-5 text-[#C2410C] dark:text-[#EA580C]" />
                  <h3 className="text-lg font-semibold">01. Opaque Table QR Ordering & Waiter POS</h3>
                  <p className="text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">
                    Generate cryptographically opaque QR tokens per table with instant revocation, bilingual English/Hindi dishes, variants, add-ons, and a unified Waiter POS for floor service.
                  </p>
                </Panel>
                <Panel className="p-6 space-y-3">
                  <ChefHat className="w-5 h-5 text-[#C2410C] dark:text-[#EA580C]" />
                  <h3 className="text-lg font-semibold">02. Real-Time KDS</h3>
                  <p className="text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">
                    Live kitchen ticket board with elapsed timers, item modifiers, and one-tap Accept, Preparing, Ready, and Served transitions.
                  </p>
                </Panel>
                <Panel className="p-6 space-y-3">
                  <Smartphone className="w-5 h-5 text-[#C2410C] dark:text-[#EA580C]" />
                  <h3 className="text-lg font-semibold">03. Direct Merchant UPI & GST</h3>
                  <p className="text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">
                    Upload your own UPI QR. Customer money goes directly to your bank account while staff independently verifies cash, UPI, card, or split tenders.
                  </p>
                </Panel>
                <Panel className="md:col-span-2 p-6 space-y-3">
                  <ShieldCheck className="w-5 h-5 text-[#C2410C] dark:text-[#EA580C]" />
                  <h3 className="text-lg font-semibold">04. Tenant Isolation & Downloadable Zip Backups</h3>
                  <p className="text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">
                    PostgreSQL Row Level Security isolates every restaurant workspace. Owners can export checksummed ZIP archives (JSON + CSV + media metadata) and safely restore with automatic pre-restore snapshots.
                  </p>
                </Panel>
              </div>
            </section>
          </>
        )}

        {route === '/features' && (
          <section className="max-w-6xl mx-auto px-6 py-16 space-y-10">
            <div className="max-w-2xl space-y-3">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">Platform Capabilities</h1>
              <p className="text-[#635D56] dark:text-[#A8A096]">
                Every module needed to run dine-in hospitality without relying on platform operators for daily workflows.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[
                ['Self-Service Onboarding & Anti-Abuse', 'Email normalization, verification, automatic branch & settings provisioning, and trial-history ledger preventing duplicate free trials.'],
                ['Menu, Variants & Hindi Support', 'Organize categories, veg/non-veg markers, spice levels, half/full variants, paid add-ons, bestseller flags, and out-of-stock toggles.'],
                ['Tables, Dining Areas & Revocable QR', 'Map dining zones, print table QR sheets, and rotate compromised QR tokens in one click.'],
                ['Decimal-Safe GST Billing & Offers', 'Server-calculated CGST, SGST, service charges, fixed/percentage promos, and split cash/UPI/card settlements.'],
                ['Role-Based Staff Workspace', 'Dedicated permissions for Owner, Restaurant Admin, Manager, Cashier, Waiter, and Chef accounts.'],
                ['Self-Service ZIP Backup & Restore', 'Versioned tenant backups with SHA-256 checksums, non-destructive restore previews, and automatic pre-restore snapshots.'],
              ].map(([title, desc]) => (
                <Panel key={title} className="p-6 space-y-2">
                  <h3 className="text-base font-semibold">{title}</h3>
                  <p className="text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">{desc}</p>
                </Panel>
              ))}
            </div>
          </section>
        )}

        {route === '/pricing' && (
          <section className="max-w-6xl mx-auto px-6 py-16 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">Transparent INR Plans</h1>
                <p className="text-[#635D56] dark:text-[#A8A096]">
                  All plans and feature limits are configured dynamically from the platform database with zero transaction commissions.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F0EB] dark:bg-[#24211E] border border-[#E5E0D8] dark:border-[#2E2A26] self-start">
                <button
                  type="button"
                  onClick={() => setBillingCycle('MONTHLY')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    billingCycle === 'MONTHLY'
                      ? 'bg-white dark:bg-[#1B1917] text-[#1A1816] dark:text-[#F5F2ED] shadow-xs'
                      : 'text-[#635D56] dark:text-[#A8A096]'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('YEARLY')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    billingCycle === 'YEARLY'
                      ? 'bg-white dark:bg-[#1B1917] text-[#1A1816] dark:text-[#F5F2ED] shadow-xs'
                      : 'text-[#635D56] dark:text-[#A8A096]'
                  }`}
                >
                  Yearly (Save ~17%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {plans.map((plan) => {
                const price = billingCycle === 'MONTHLY' ? plan.monthlyInr : plan.yearlyInr;
                return (
                  <Panel key={plan.id} className="p-6 flex flex-col justify-between">
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-lg font-semibold">{plan.name}</h3>
                        <p className="text-xs text-[#635D56] dark:text-[#A8A096] mt-1">{plan.tagline}</p>
                      </div>
                      <div className="pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                        <div className="font-mono-tabular text-2xl font-bold">{formatInr(price)}</div>
                        <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                          {plan.isFree
                            ? 'Free tier · No trial needed'
                            : `per ${billingCycle === 'MONTHLY' ? 'month' : 'year'} · ${plan.trialDays}-day free trial`}
                        </div>
                      </div>
                      <ul className="space-y-2.5 text-sm">
                        {plan.entitlements.map((ent) => (
                          <li key={ent.id} className="flex items-start gap-2">
                            <Check className={`w-4 h-4 mt-0.5 shrink-0 ${ent.isEnabled ? 'text-[#15803D] dark:text-[#22C55E]' : 'text-[#635D56]/40'}`} />
                            <span className={ent.isEnabled ? '' : 'line-through text-[#635D56] dark:text-[#A8A096]'}>
                              {ent.label}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="pt-6">
                      <Button className="w-full" variant={plan.code === 'GROWTH' ? 'primary' : 'secondary'} onClick={() => navigate('/register')}>
                        {plan.isFree ? 'Start Free' : `Start ${plan.trialDays}-Day Trial`}
                      </Button>
                    </div>
                  </Panel>
                );
              })}
            </div>
          </section>
        )}

        {route === '/about' && (
          <section className="max-w-4xl mx-auto px-6 py-16 space-y-6">
            <h1 className="font-display text-3xl font-bold tracking-tight">About RasoiOS</h1>
            <p className="text-[#635D56] dark:text-[#A8A096] leading-relaxed">
              RasoiOS is architected specifically for independent Indian restaurants that need modern table QR ordering, Waiter POS, KDS, and GST billing without surrendering ownership of their customer data or revenue.
            </p>
            <Panel className="p-6 space-y-3">
              <h2 className="text-lg font-semibold">Core Architectural Commitments</h2>
              <ul className="space-y-2 text-sm text-[#635D56] dark:text-[#A8A096]">
                <li>1. Strict database-level tenant isolation (PostgreSQL Row Level Security).</li>
                <li>2. Direct merchant UPI settlements — zero platform escrow or transaction commissions.</li>
                <li>3. Portable, checksummed ZIP backups owned by every restaurant operator.</li>
              </ul>
            </Panel>
          </section>
        )}

        {route === '/contact' && (
          <section className="max-w-xl mx-auto px-6 py-16 space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-3xl font-bold tracking-tight">Contact Onboarding & Support</h1>
              <p className="text-sm text-[#635D56] dark:text-[#A8A096]">
                Questions about multi-outlet rollouts, GST invoicing, or enterprise onboarding? Send a request directly to the platform team.
              </p>
            </div>
            {contactMsg && <AlertBanner tone="success" message={contactMsg} />}
            {contactErr && <AlertBanner tone="error" message={contactErr} />}
            <Panel className="p-6">
              <form onSubmit={handleContactSubmit} className="space-y-4">
                <Input label="Your Name" required value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} />
                <Input label="Work Email" type="email" required value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} />
                <Input label="Subject" required value={contactForm.subject} onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })} />
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium">Message</span>
                  <textarea
                    required
                    rows={4}
                    value={contactForm.message}
                    onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                    className="w-full p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#121110] text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                  />
                </label>
                <Button type="submit" className="w-full">Submit Request</Button>
              </form>
            </Panel>
          </section>
        )}

        {(route === '/terms' || route === '/privacy') && (
          <section className="max-w-3xl mx-auto px-6 py-16 space-y-5">
            <h1 className="font-display text-3xl font-bold tracking-tight">
              {route === '/terms' ? 'Terms of Service' : 'Privacy & Data Retention Policy'}
            </h1>
            <Panel className="p-6 space-y-4 text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">
              <p>
                Each registered restaurant workspace operates as an isolated tenant. Restaurant owners retain full ownership of their menus, orders, billing records, and downloadable backup archives.
              </p>
              <p>
                To prevent abuse of free trial promotions, RasoiOS retains a minimal cryptographic hash of verified onboarding emails in the trial-eligibility ledger even after workspace deletion, strictly in accordance with platform retention rules.
              </p>
              <p>
                GST configurations and invoice layouts are customizable per restaurant and should be reviewed with a qualified accounting professional prior to commercial tax filing.
              </p>
            </Panel>
          </section>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
