import React, { useEffect, useState } from 'react';
import { SubscriptionPlan } from '../../packages/shared/src/types';
import { AlertBanner, Button, Input, Panel, Select } from '../components/ui';
import { apiRequest, setInMemoryToken } from '../lib/api';
import { Link, useRouter } from '../lib/router';

export interface MePayload {
  user: {
    id: string;
    email: string;
    name: string;
    mobile: string;
    emailVerifiedAt: string | null;
    isPlatformAdmin: boolean;
  };
  memberships: {
    membershipId: string;
    restaurantId: string;
    restaurantName: string;
    restaurantSlug: string;
    restaurantStatus: string;
    role: string;
    permissions: string[];
    subscriptionStatus: string | null;
    planName: string | null;
  }[];
  activeWorkspace: {
    membershipId: string;
    restaurantId: string;
    restaurantName: string;
    restaurantSlug: string;
    restaurantStatus: string;
    role: string;
    permissions: string[];
    subscriptionStatus: string | null;
    planName: string | null;
  } | null;
  trialEligible: boolean;
}

export function RegisterPage({ onAuthenticated }: { onAuthenticated: (me: MePayload) => void }) {
  const { navigate } = useRouter();
  const [form, setForm] = useState({ name: '', email: '', mobile: '', password: '' });
  const [devToken, setDevToken] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [step, setStep] = useState<'register' | 'verify'>('register');
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        sessionToken: string;
        autoVerified?: boolean;
        devVerificationToken?: string;
      }>('/auth/register', { method: 'POST', body: form });
      setInMemoryToken(res.sessionToken);

      const me = await apiRequest<MePayload>('/auth/me');
      onAuthenticated(me);

      // Direct sign-in: if auto-verified, proceed straight into restaurant setup
      if (res.autoVerified || me.user.emailVerifiedAt) {
        navigate('/onboarding');
        return;
      }

      if (res.devVerificationToken) {
        setDevToken(res.devVerificationToken);
        setVerifyCode(res.devVerificationToken);
      }
      setStep('verify');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      await apiRequest('/auth/verify-email', { method: 'POST', body: { token: verifyCode } });
      const me = await apiRequest<MePayload>('/auth/me');
      onAuthenticated(me);
      navigate('/onboarding');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setErr(null);
    const res = await apiRequest<{ devVerificationToken?: string }>('/auth/resend-verification', {
      method: 'POST',
      body: { email: form.email },
    });
    if (res.devVerificationToken) {
      setDevToken(res.devVerificationToken);
      setVerifyCode(res.devVerificationToken);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex flex-col justify-center px-6 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="font-display text-lg font-bold">RasoiOS</Link>
          <Link href="/login" className="text-xs font-medium text-[#C2410C] dark:text-[#EA580C] hover:underline">
            Already have an account? Sign in
          </Link>
        </div>
        <Panel className="p-6 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold">
              {step === 'register' ? 'Register Restaurant Owner' : 'Verify Your Email'}
            </h1>
            <p className="text-sm text-[#635D56] dark:text-[#A8A096] mt-1">
              {step === 'register'
                ? 'Step 1 of 2 — Create your owner account before provisioning your workspace.'
                : `Enter the verification token sent to ${form.email}.`}
            </p>
          </div>
          {err && <AlertBanner tone="error" message={err} />}

          {step === 'register' ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <Input label="Owner Full Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input label="Owner Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Input label="Mobile Number" required placeholder="+91 98..." value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
              <Input label="Password (min 8 chars)" type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Creating account...' : 'Continue to Email Verification'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              {devToken && (
                <AlertBanner
                  tone="info"
                  message={`One-time verification code (no SMTP provider configured yet): ${devToken}`}
                />
              )}
              <Input label="Verification Token" required value={verifyCode} onChange={(e) => setVerifyCode(e.target.value)} />
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Verifying...' : 'Verify & Continue to Restaurant Setup'}
              </Button>
              <Button type="button" variant="ghost" size="sm" className="w-full" onClick={handleResend}>
                Resend Verification Token
              </Button>
            </form>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function LoginPage({ onAuthenticated }: { onAuthenticated: (me: MePayload) => void }) {
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoAccountsEnabled, setDemoAccountsEnabled] = useState(false);

  useEffect(() => {
    apiRequest<{ demoAccountsEnabled?: boolean }>('/public/plans')
      .then((res) => setDemoAccountsEnabled(Boolean(res.demoAccountsEnabled)))
      .catch(() => {});
  }, []);

  async function doLogin(targetEmail: string, targetPassword: string) {
    setErr(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ sessionToken: string; me: MePayload }>('/auth/login', {
        method: 'POST',
        body: { email: targetEmail, password: targetPassword },
      });
      setInMemoryToken(res.sessionToken);
      onAuthenticated(res.me);
      if (res.me.activeWorkspace) {
        navigate('/app/dashboard');
      } else if (res.me.user.emailVerifiedAt) {
        navigate('/onboarding');
      } else {
        navigate('/app/dashboard');
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex flex-col justify-center px-6 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="font-display text-lg font-bold">RasoiOS</Link>
          <Link href="/register" className="text-xs font-medium text-[#C2410C] dark:text-[#EA580C] hover:underline">
            New restaurant? Register
          </Link>
        </div>
        <Panel className="p-6 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold">Sign in to your workspace</h1>
            <p className="text-sm text-[#635D56] dark:text-[#A8A096] mt-1">
              Owners, managers, cashiers, waiters, and kitchen staff sign in here.
            </p>
          </div>
          {err && <AlertBanner tone="error" message={err} />}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              doLogin(email, password);
            }}
            className="space-y-4"
          >
            <Input label="Email Address" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="flex justify-end">
              <Link href="/forgot-password" className="text-xs text-[#C2410C] dark:text-[#EA580C] hover:underline">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

            <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-[#635D56] dark:text-[#A8A096]">
                <span>{demoAccountsEnabled ? '1-Click Direct Sign In (Demo Workspaces)' : 'Platform owner?'}</span>
                <Link href="/admin" className="text-[#C2410C] dark:text-[#EA580C] hover:underline font-semibold">
                  Super Admin →
                </Link>
              </div>
              {demoAccountsEnabled && (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={loading}
                  onClick={() => doLogin('owner@spicecourtyard.in', 'DemoPass@2026')}
                >
                  Tenant A · Owner
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={loading}
                  onClick={() => doLogin('owner@dakshincoastal.in', 'DemoPass@2026')}
                >
                  Tenant B · Owner
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={loading}
                  onClick={() => doLogin('waiter@spicecourtyard.in', 'DemoPass@2026')}
                >
                  Tenant A · Waiter
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={loading}
                  onClick={() => doLogin('chef@spicecourtyard.in', 'DemoPass@2026')}
                >
                  Tenant A · Chef KDS
                </Button>
              </div>
              )}
            </div>
        </Panel>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [stage, setStage] = useState<'request' | 'reset'>('request');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function requestReset(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiRequest<{ devResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      if (res.devResetToken) setToken(res.devResetToken);
      setMsg('If the account exists, a password reset token has been generated.');
      setStage('reset');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Request failed');
    }
  }

  async function confirmReset(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword },
      });
      navigate('/login');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Reset failed');
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] flex flex-col justify-center px-6 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <Link href="/login" className="text-xs font-medium text-[#C2410C] dark:text-[#EA580C] hover:underline">
          Back to Sign in
        </Link>
        <Panel className="p-6 space-y-4">
          <h1 className="font-display text-2xl font-bold">Password Recovery</h1>
          {msg && <AlertBanner tone="info" message={msg} />}
          {err && <AlertBanner tone="error" message={err} />}
          {stage === 'request' ? (
            <form onSubmit={requestReset} className="space-y-4">
              <Input label="Registered Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button type="submit" className="w-full">Send Recovery Token</Button>
            </form>
          ) : (
            <form onSubmit={confirmReset} className="space-y-4">
              <Input label="Reset Token" required value={token} onChange={(e) => setToken(e.target.value)} />
              <Input label="New Password" type="password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              <Button type="submit" className="w-full">Update Password</Button>
            </form>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function OnboardingPage({
  me,
  onOnboarded,
}: {
  me: MePayload | null;
  onOnboarded: (updatedMe: MePayload) => void;
}) {
  const { navigate } = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [form, setForm] = useState({
    name: '',
    description: '',
    businessEmail: me?.user.email || '',
    contactNumber: me?.user.mobile || '',
    address: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400001',
    country: 'India',
    gstin: '',
    planCode: 'STARTER',
    billingCycle: 'MONTHLY',
  });
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest<{ plans: SubscriptionPlan[] }>('/public/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ me: MePayload }>('/onboarding/restaurant', {
        method: 'POST',
        body: form,
      });
      onOnboarded(res.me);
      navigate('/app/dashboard');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Onboarding failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#121110] px-6 py-12">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg font-bold">RasoiOS Onboarding</span>
          <span className="text-xs text-[#635D56] dark:text-[#A8A096]">
            {me?.trialEligible ? 'Eligible for Free Trial' : 'Trial already claimed for this email'}
          </span>
        </div>
        <Panel className="p-6 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold">Configure Your Restaurant Workspace</h1>
            <p className="text-sm text-[#635D56] dark:text-[#A8A096] mt-1">
              Creates your isolated tenant workspace, primary outlet branch, INR/IST defaults, and subscription automatically.
            </p>
          </div>
          {err && <AlertBanner tone="error" message={err} />}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Restaurant Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input label="Business Email" type="email" required value={form.businessEmail} onChange={(e) => setForm({ ...form, businessEmail: e.target.value })} />
              <Input label="Contact Number" required value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} />
              <Input label="GSTIN (Optional)" placeholder="27AABCS1429B1Z5" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
            </div>
            <Input label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <Input label="Street Address" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Input label="City" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              <Input label="State" required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
              <Input label="Postal Code" required value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
              <Input label="Country" required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
              <Select label="Starting Plan" value={form.planCode} onChange={(e) => setForm({ ...form, planCode: e.target.value })}>
                {plans.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.name} ({p.isFree ? 'Free' : `₹${p.monthlyInr}/mo`})
                  </option>
                ))}
              </Select>
              <Select label="Billing Cycle" value={form.billingCycle} onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
              </Select>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? 'Provisioning Workspace...' : 'Launch Restaurant Workspace'}
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
