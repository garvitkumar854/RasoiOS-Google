import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Plus, ShieldCheck, Upload } from 'lucide-react';
import { formatInr, subtractInr } from '../../../packages/shared/src/money';
import {
  BackupJob,
  Bill,
  BillingCycle,
  Customer,
  DiscountOffer,
  NotificationRecord,
  Order,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantSettings,
  StaffRole,
  Subscription,
  SubscriptionHistoryEntry,
  SubscriptionPlan,
} from '../../../packages/shared/src/types';
import { AlertBanner, Button, ConfirmDialog, EmptyState, Input, Modal, Panel, Select, StatusLabel } from '../../components/ui';
import { apiRequest, getInMemoryToken } from '../../lib/api';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result);
      resolve(str.includes(',') ? str.split(',')[1] : str);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function BillingAndPaymentsView() {
  const [bills, setBills] = useState<(Bill & { orderNumber: string; tableLabel: string })[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [unbilledOrders, setUnbilledOrders] = useState<Order[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [genModal, setGenModal] = useState(false);
  const [genForm, setGenForm] = useState({ orderId: '', offerCode: '' });

  const [payModal, setPayModal] = useState<(Bill & { orderNumber: string }) | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>(PaymentMethod.UPI);
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [splitCash, setSplitCash] = useState('0.00');
  const [splitUpi, setSplitUpi] = useState('0.00');

  async function load() {
    try {
      const [bRes, oRes] = await Promise.all([
        apiRequest<{ bills: typeof bills; payments: Payment[] }>('/tenant/billing'),
        apiRequest<{ orders: (Order & { bill?: Bill | null })[] }>('/tenant/orders'),
      ]);
      setBills(bRes.bills);
      setPayments(bRes.payments);
      const unbilled = oRes.orders.filter((o) => !o.bill && o.status !== 'CANCELLED');
      setUnbilledOrders(unbilled);
      if (unbilled[0] && !genForm.orderId) {
        setGenForm((f) => ({ ...f, orderId: unbilled[0].id }));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load billing');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleGenerateBill(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/tenant/bills', {
        method: 'POST',
        body: { orderId: genForm.orderId, offerCode: genForm.offerCode.trim() || null },
      });
      setGenModal(false);
      setGenForm({ orderId: '', offerCode: '' });
      setMsg('GST Bill calculated on server.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to generate bill');
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payModal) return;
    setErr(null);
    try {
      await apiRequest('/tenant/payments', {
        method: 'POST',
        body:
          payMethod === PaymentMethod.SPLIT
            ? {
                billId: payModal.id,
                method: PaymentMethod.SPLIT,
                amountInr: subtractInr(payModal.totalPayableInr, payModal.paidAmountInr),
                splitLegs: [
                  { method: 'CASH', amountInr: splitCash, referenceId: '' },
                  { method: 'UPI', amountInr: splitUpi, referenceId: payRef },
                ],
              }
            : {
                billId: payModal.id,
                method: payMethod,
                amountInr: payAmount,
                referenceId: payRef,
              },
      });
      setPayModal(null);
      setPayRef('');
      setMsg('Payment verified and recorded.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Payment recording failed');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Billing, GST & Payments</h1>
          <p className="text-xs text-[#635D56] dark:text-[#A8A096]">
            Decimal-safe server totals · Staff independently verify Cash, UPI, Card, or Split settlements.
          </p>
        </div>
        <Button size="sm" onClick={() => setGenModal(true)} disabled={unbilledOrders.length === 0}>
          <Plus className="w-4 h-4" />
          Generate Bill
        </Button>
      </div>

      {msg && <AlertBanner tone="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <tr>
              <th className="p-4">Invoice</th>
              <th className="p-4 text-right">Subtotal</th>
              <th className="p-4 text-right">Discount</th>
              <th className="p-4 text-right">CGST + SGST</th>
              <th className="p-4 text-right">Total Payable</th>
              <th className="p-4 text-right">Paid</th>
              <th className="p-4">Status</th>
              <th className="p-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
            {bills.map((b) => {
              const due = subtractInr(b.totalPayableInr, b.paidAmountInr);
              return (
                <tr key={b.id}>
                  <td className="p-4">
                    <div className="font-mono-tabular font-semibold">{b.billNumber}</div>
                    <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                      {b.orderNumber} · {b.tableLabel}
                    </div>
                    {b.customerMarkedUpiPaidAt && b.paymentStatus !== PaymentStatus.PAID && (
                      <div className="text-xs font-medium text-[#B45309] dark:text-[#F59E0B] mt-0.5">
                        Guest tapped "I Paid UPI" — verify bank app before confirming
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-right font-mono-tabular">{formatInr(b.subtotalInr)}</td>
                  <td className="p-4 text-right font-mono-tabular">
                    {Number(b.discountInr) > 0 ? `-${formatInr(b.discountInr)}` : '—'}
                  </td>
                  <td className="p-4 text-right font-mono-tabular text-xs">
                    {formatInr(Number(b.cgstInr) + Number(b.sgstInr))}
                    <div className="text-[11px] text-[#635D56] dark:text-[#A8A096]">
                      {b.cgstPercent}% + {b.sgstPercent}%
                    </div>
                  </td>
                  <td className="p-4 text-right font-mono-tabular font-bold">{formatInr(b.totalPayableInr)}</td>
                  <td className="p-4 text-right font-mono-tabular">{formatInr(b.paidAmountInr)}</td>
                  <td className="p-4">
                    <StatusLabel tone={b.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                      {b.paymentStatus}
                    </StatusLabel>
                  </td>
                  <td className="p-4 text-right">
                    {b.paymentStatus !== PaymentStatus.PAID && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setPayModal(b);
                          setPayAmount(due);
                          setSplitCash((Number(due) / 2).toFixed(2));
                          setSplitUpi((Number(due) - Number((Number(due) / 2).toFixed(2))).toFixed(2));
                        }}
                      >
                        Record Payment
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel className="p-5 space-y-3">
        <h2 className="text-base font-semibold">Payment Reconciliation Log</h2>
        {payments.length === 0 ? (
          <p className="text-sm text-[#635D56] dark:text-[#A8A096]">No payment settlements recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26] text-sm">
            {payments.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-medium">{p.method}</span>
                  {p.referenceId && <span className="ml-2 font-mono-tabular text-xs text-[#635D56] dark:text-[#A8A096]">Ref: {p.referenceId}</span>}
                </div>
                <div className="font-mono-tabular font-semibold">{formatInr(p.amountInr)}</div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Modal open={genModal} title="Generate GST Bill" onClose={() => setGenModal(false)}>
        <form onSubmit={handleGenerateBill} className="space-y-4">
          <Select label="Select Unbilled Order" value={genForm.orderId} onChange={(e) => setGenForm({ ...genForm, orderId: e.target.value })}>
            {unbilledOrders.map((o) => (
              <option key={o.id} value={o.id}>{o.orderNumber} · {o.tableLabel}</option>
            ))}
          </Select>
          <Input label="Offer / Discount Code (Optional)" placeholder="e.g. WELCOME10" value={genForm.offerCode} onChange={(e) => setGenForm({ ...genForm, offerCode: e.target.value })} />
          <Button type="submit" className="w-full">Calculate & Issue Bill</Button>
        </form>
      </Modal>

      <Modal open={Boolean(payModal)} title={`Verify Payment · ${payModal?.billNumber || ''}`} onClose={() => setPayModal(null)}>
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <Select label="Payment Method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
            <option value={PaymentMethod.UPI}>Merchant UPI (Verified)</option>
            <option value={PaymentMethod.CASH}>Cash</option>
            <option value={PaymentMethod.CARD}>Card Terminal</option>
            <option value={PaymentMethod.SPLIT}>Split (Cash + UPI)</option>
          </Select>
          {payMethod === PaymentMethod.SPLIT ? (
            <div className="grid grid-cols-2 gap-3">
              <Input label="Cash INR" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
              <Input label="UPI INR" value={splitUpi} onChange={(e) => setSplitUpi(e.target.value)} />
            </div>
          ) : (
            <Input label="Amount Received (INR)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          )}
          <Input label="UTR / Reference ID (Optional)" placeholder="e.g. UPI-6349..." value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          <Button type="submit" className="w-full">Confirm Payment Verified</Button>
        </form>
      </Modal>
    </div>
  );
}

export function OffersView() {
  const [offers, setOffers] = useState<DiscountOffer[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: '',
    title: '',
    discountType: 'PERCENTAGE' as 'FIXED' | 'PERCENTAGE',
    discountValue: '10.00',
    minOrderInr: '500.00',
    startsAt: new Date().toISOString().slice(0, 10),
    endsAt: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
  });

  async function load() {
    const res = await apiRequest<{ offers: DiscountOffer[] }>('/tenant/offers');
    setOffers(res.offers);
  }
  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/tenant/offers', {
      method: 'POST',
      body: {
        ...form,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(`${form.endsAt}T23:59:59Z`).toISOString(),
      },
    });
    setOpen(false);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Discounts & Offers</h1>
        <Button size="sm" onClick={() => setOpen(true)}>Create Offer</Button>
      </div>
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <tr>
              <th className="p-4">Code</th>
              <th className="p-4">Title</th>
              <th className="p-4">Discount</th>
              <th className="p-4">Min Order</th>
              <th className="p-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
            {offers.map((o) => (
              <tr key={o.id}>
                <td className="p-4 font-mono-tabular font-bold">{o.code}</td>
                <td className="p-4">{o.title}</td>
                <td className="p-4 font-mono-tabular">
                  {o.discountType === 'PERCENTAGE' ? `${o.discountValue}%` : formatInr(o.discountValue)}
                </td>
                <td className="p-4 font-mono-tabular">{formatInr(o.minOrderInr)}</td>
                <td className="p-4">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/tenant/offers/${o.id}`, { method: 'PATCH', body: { isActive: !o.isActive } });
                      load();
                    }}
                  >
                    <StatusLabel tone={o.isActive ? 'success' : 'neutral'}>{o.isActive ? 'Active' : 'Inactive'}</StatusLabel>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Modal open={open} title="New Discount Offer" onClose={() => setOpen(false)}>
        <form onSubmit={create} className="space-y-4">
          <Input label="Promo Code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          <Input label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Type" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'FIXED' | 'PERCENTAGE' })}>
              <option value="PERCENTAGE">Percentage (%)</option>
              <option value="FIXED">Fixed Amount (INR)</option>
            </Select>
            <Input label="Value" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} />
          </div>
          <Input label="Minimum Order (INR)" value={form.minOrderInr} onChange={(e) => setForm({ ...form, minOrderInr: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Starts" type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            <Input label="Ends" type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Save Offer</Button>
        </form>
      </Modal>
    </div>
  );
}

export function CustomersView() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  useEffect(() => {
    apiRequest<{ customers: Customer[] }>('/tenant/customers').then((r) => setCustomers(r.customers));
  }, []);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">Restaurant Guests</h1>
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <tr>
              <th className="p-4">Guest Name</th>
              <th className="p-4">Phone</th>
              <th className="p-4 text-right">Orders Placed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
            {customers.map((c) => (
              <tr key={c.id}>
                <td className="p-4 font-medium">{c.name}</td>
                <td className="p-4 font-mono-tabular">{c.phone || '—'}</td>
                <td className="p-4 text-right font-mono-tabular">{c.visitCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

export function StaffView() {
  const [staff, setStaff] = useState<{ membershipId: string; name: string; email: string; mobile: string; role: StaffRole; isActive: boolean }[]>([]);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', email: '', mobile: '', password: '', role: StaffRole.WAITER });

  async function load() {
    const res = await apiRequest<{ staff: typeof staff }>('/tenant/staff');
    setStaff(res.staff);
  }
  useEffect(() => {
    load();
  }, []);

  async function addStaff(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/tenant/staff', { method: 'POST', body: form });
      setOpen(false);
      setForm({ name: '', email: '', mobile: '', password: '', role: StaffRole.WAITER });
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to add staff');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Staff & Role Permissions</h1>
          <p className="text-xs text-[#635D56] dark:text-[#A8A096]">Every account signs in individually and is authorized server-side.</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>Add Staff Member</Button>
      </div>
      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <tr>
              <th className="p-4">Name</th>
              <th className="p-4">Email & Mobile</th>
              <th className="p-4">Role</th>
              <th className="p-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
            {staff.map((s) => (
              <tr key={s.membershipId}>
                <td className="p-4 font-medium">{s.name}</td>
                <td className="p-4 text-xs text-[#635D56] dark:text-[#A8A096]">{s.email} · {s.mobile}</td>
                <td className="p-4">
                  {s.role === StaffRole.OWNER ? (
                    <span className="font-medium">OWNER</span>
                  ) : (
                    <select
                      value={s.role}
                      onChange={async (e) => {
                        await apiRequest(`/tenant/staff/${s.membershipId}`, {
                          method: 'PATCH',
                          body: { role: e.target.value },
                        });
                        load();
                      }}
                      className="h-8 px-2 rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#121110] text-xs"
                    >
                      {[StaffRole.RESTAURANT_ADMIN, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER, StaffRole.CHEF].map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="p-4">
                  {s.role === StaffRole.OWNER ? (
                    <StatusLabel tone="success">Active</StatusLabel>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/tenant/staff/${s.membershipId}`, {
                          method: 'PATCH',
                          body: { isActive: !s.isActive },
                        });
                        load();
                      }}
                    >
                      <StatusLabel tone={s.isActive ? 'success' : 'danger'}>
                        {s.isActive ? 'Active' : 'Deactivated'}
                      </StatusLabel>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Modal open={open} title="Add Staff Account" onClose={() => setOpen(false)}>
        <form onSubmit={addStaff} className="space-y-4">
          <Input label="Staff Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Staff Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="Mobile" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
          <Input label="Initial Password (min 8 chars)" type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <Select label="Assigned Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}>
            <option value={StaffRole.RESTAURANT_ADMIN}>Restaurant Admin</option>
            <option value={StaffRole.MANAGER}>Manager</option>
            <option value={StaffRole.CASHIER}>Cashier</option>
            <option value={StaffRole.WAITER}>Waiter</option>
            <option value={StaffRole.CHEF}>Chef / Kitchen Staff</option>
          </Select>
          <Button type="submit" className="w-full">Create Staff Account</Button>
        </form>
      </Modal>
    </div>
  );
}

export function ReportsView() {
  const [report, setReport] = useState<{
    dailySeries: { date: string; orders: number; revenueInr: number }[];
    statusCounts: Record<string, number>;
    paymentMethods: { method: string; amountInr: string }[];
    topItems: { itemName: string; quantity: number; revenueInr: string }[];
    gstSummary: { taxableInr: string; cgstInr: string; sgstInr: string; serviceChargeInr: string; grossInr: string };
  } | null>(null);

  useEffect(() => {
    apiRequest<NonNullable<typeof report>>('/tenant/reports/summary').then(setReport);
  }, []);

  async function downloadCsv() {
    const token = getInMemoryToken();
    const res = await fetch('/api/tenant/reports/export.csv', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rasoios-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!report) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Business & GST Reports</h1>
          <p className="text-xs text-[#635D56] dark:text-[#A8A096]">Computed directly from verified restaurant database records.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={downloadCsv}>
          <Download className="w-4 h-4" />
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="lg:col-span-2 p-5 space-y-4">
          <h2 className="text-base font-semibold">Daily Paid Revenue (INR)</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" opacity={0.4} />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="revenueInr" fill="#C2410C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5 space-y-3">
          <h2 className="text-base font-semibold">GST & Tax Summary (Paid Bills)</h2>
          <div className="space-y-2.5 text-sm">
            {[
              ['Taxable Value', report.gstSummary.taxableInr],
              ['Service Charge', report.gstSummary.serviceChargeInr],
              ['CGST Collected', report.gstSummary.cgstInr],
              ['SGST Collected', report.gstSummary.sgstInr],
              ['Gross Settled', report.gstSummary.grossInr],
            ].map(([label, val]) => (
              <div key={label} className="flex justify-between py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <span className="text-[#635D56] dark:text-[#A8A096]">{label}</span>
                <span className="font-mono-tabular font-semibold">{formatInr(val)}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Panel className="p-5 space-y-3">
          <h2 className="text-base font-semibold">Top Selling Dishes</h2>
          {report.topItems.map((item) => (
            <div key={item.itemName} className="flex justify-between text-sm py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span>{item.itemName} ({item.quantity} sold)</span>
              <span className="font-mono-tabular font-semibold">{formatInr(item.revenueInr)}</span>
            </div>
          ))}
        </Panel>
        <Panel className="p-5 space-y-3">
          <h2 className="text-base font-semibold">Payment Methods Breakdown</h2>
          {report.paymentMethods.map((pm) => (
            <div key={pm.method} className="flex justify-between text-sm py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span>{pm.method}</span>
              <span className="font-mono-tabular font-semibold">{formatInr(pm.amountInr)}</span>
            </div>
          ))}
        </Panel>
      </div>
    </div>
  );
}

export function BackupsView() {
  const [jobs, setJobs] = useState<BackupJob[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [uploadBase64, setUploadBase64] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    restaurantName: string;
    createdAtUtc: string;
    version: string;
    checksumVerified: boolean;
    counts: Record<string, number>;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function load() {
    try {
      const res = await apiRequest<{ jobs: BackupJob[]; notifications: NotificationRecord[] }>('/tenant/backups');
      setJobs(res.jobs);
      setNotifications(res.notifications);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load backups');
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function createBackup() {
    setErr(null);
    const job = await apiRequest<BackupJob>('/tenant/backups', { method: 'POST' });
    setMsg(`Created checksummed backup (${job.recordCount} records).`);
    load();
  }

  async function downloadBackup(id: string) {
    const token = getInMemoryToken();
    const res = await fetch(`/api/tenant/backups/${id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rasoios-backup-${id.slice(0, 8)}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setPreview(null);
    try {
      const b64 = await fileToBase64(file);
      const res = await apiRequest<NonNullable<typeof preview>>('/tenant/backups/preview', {
        method: 'POST',
        body: { zipBase64: b64 },
      });
      setUploadBase64(b64);
      setPreview(res);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Backup validation failed');
    }
  }

  async function runRestore() {
    if (!uploadBase64) return;
    setConfirmOpen(false);
    setErr(null);
    try {
      const res = await apiRequest<{ preRestoreBackupId: string }>('/tenant/backups/restore', {
        method: 'POST',
        body: { zipBase64: uploadBase64 },
      });
      setMsg(`Workspace restored safely. Pre-restore snapshot saved (${res.preRestoreBackupId.slice(0, 8)}).`);
      setPreview(null);
      setUploadBase64(null);
      load();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Restore failed');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Self-Service Backups & Safe Restore</h1>
          <p className="text-xs text-[#635D56] dark:text-[#A8A096]">
            Versioned ZIP archives (JSON + CSV + SHA-256 checksums, zero password secrets). Restores auto-snapshot current data first.
          </p>
        </div>
        <Button size="sm" onClick={createBackup}>
          <ShieldCheck className="w-4 h-4" />
          Create Backup Now
        </Button>
      </div>

      {msg && <AlertBanner tone="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Restore from Backup Archive (.zip)</h2>
          <label className="flex items-center justify-center gap-2 p-6 rounded-xl border border-dashed border-[#E5E0D8] dark:border-[#2E2A26] cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#121110]">
            <Upload className="w-4 h-4" />
            <span className="text-sm font-medium">Select .zip backup file to validate & preview</span>
            <input type="file" accept=".zip" onChange={handleFileSelect} className="hidden" />
          </label>
          {preview && (
            <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] space-y-3 text-sm">
              <div className="font-semibold">Verified Archive: {preview.restaurantName}</div>
              <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                Version {preview.version} · Created {preview.createdAtUtc} · Checksums OK
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular">
                {Object.entries(preview.counts).map(([k, v]) => (
                  <div key={k} className="p-2 rounded bg-[#FAF9F7] dark:bg-[#121110]">
                    {k}: {v}
                  </div>
                ))}
              </div>
              <Button variant="danger" className="w-full" onClick={() => setConfirmOpen(true)}>
                Restore This Snapshot
              </Button>
            </div>
          )}
        </Panel>

        <Panel className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Workspace Notifications</h2>
          {notifications.length === 0 ? (
            <p className="text-sm text-[#635D56] dark:text-[#A8A096]">No platform alerts or reminders.</p>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div key={n.id} className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] text-sm">
                  <div className="font-medium">{n.title}</div>
                  <div className="text-xs text-[#635D56] dark:text-[#A8A096] mt-0.5">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-[#635D56] dark:text-[#A8A096] border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <tr>
              <th className="p-4">Timestamp (UTC)</th>
              <th className="p-4">Kind</th>
              <th className="p-4 text-right">Records</th>
              <th className="p-4">SHA-256 Checksum</th>
              <th className="p-4 text-right">Download</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="p-4 font-mono-tabular text-xs">{j.createdAt}</td>
                <td className="p-4 text-xs">{j.kind}</td>
                <td className="p-4 text-right font-mono-tabular">{j.recordCount}</td>
                <td className="p-4 font-mono-tabular text-xs">{j.checksum.slice(0, 20)}...</td>
                <td className="p-4 text-right">
                  <Button size="sm" variant="secondary" onClick={() => downloadBackup(j.id)}>
                    Download .zip
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Safe Workspace Restore"
        message="RasoiOS will first save an automatic Pre-Restore Snapshot of your current workspace, then restore all records from the verified archive inside a single atomic operation."
        confirmLabel="Create Snapshot & Restore"
        danger
        onConfirm={runRestore}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

export function SettingsAndSubscriptionView({ mode }: { mode: 'settings' | 'subscription' }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [subData, setSubData] = useState<{
    subscription: Subscription;
    plan: SubscriptionPlan;
    history: SubscriptionHistoryEntry[];
    availablePlans: SubscriptionPlan[];
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    try {
      const [sRes, subRes] = await Promise.all([
        apiRequest<{ restaurant: Restaurant; settings: RestaurantSettings }>('/tenant/settings'),
        apiRequest<NonNullable<typeof subData>>('/tenant/subscription'),
      ]);
      setRestaurant(sRes.restaurant);
      setSettings(sRes.settings);
      setSubData(subRes);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load settings');
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!restaurant || !settings) return;
    setErr(null);
    try {
      await apiRequest('/tenant/settings', {
        method: 'PATCH',
        body: {
          restaurantName: restaurant.name,
          description: restaurant.description,
          businessEmail: restaurant.businessEmail,
          contactNumber: restaurant.contactNumber,
          address: restaurant.address,
          city: restaurant.city,
          state: restaurant.state,
          postalCode: restaurant.postalCode,
          gstin: restaurant.gstin,
          timezone: restaurant.timezone,
          gstEnabled: settings.gstEnabled,
          cgstPercent: settings.cgstPercent,
          sgstPercent: settings.sgstPercent,
          serviceChargePercent: settings.serviceChargePercent,
          upiId: settings.upiId,
          upiQrDataUrl: settings.upiQrDataUrl,
          receiptHeader: settings.receiptHeader,
          receiptFooter: settings.receiptFooter,
          requireGuestPhone: settings.requireGuestPhone,
          customerMenuNotice: settings.customerMenuNotice,
        },
      });
      setMsg('Restaurant settings updated.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Save failed');
    }
  }

  return (
    <div className="space-y-6">
      {msg && <AlertBanner tone="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onDismiss={() => setErr(null)} />}

      {mode === 'settings' && restaurant && settings && (
        <form onSubmit={saveSettings} className="space-y-6 max-w-3xl">
          <h1 className="font-display text-2xl font-bold">Restaurant Profile, GST & UPI Settings</h1>
          <Panel className="p-6 space-y-4">
            <h2 className="text-base font-semibold">Business Profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Restaurant Name" value={restaurant.name} onChange={(e) => setRestaurant({ ...restaurant, name: e.target.value })} />
              <Input label="GSTIN" value={restaurant.gstin} onChange={(e) => setRestaurant({ ...restaurant, gstin: e.target.value })} />
              <Input label="Business Email" value={restaurant.businessEmail} onChange={(e) => setRestaurant({ ...restaurant, businessEmail: e.target.value })} />
              <Input label="Contact Number" value={restaurant.contactNumber} onChange={(e) => setRestaurant({ ...restaurant, contactNumber: e.target.value })} />
            </div>
            <Input label="Street Address" value={restaurant.address} onChange={(e) => setRestaurant({ ...restaurant, address: e.target.value })} />
            <div className="grid grid-cols-3 gap-3">
              <Input label="City" value={restaurant.city} onChange={(e) => setRestaurant({ ...restaurant, city: e.target.value })} />
              <Input label="State" value={restaurant.state} onChange={(e) => setRestaurant({ ...restaurant, state: e.target.value })} />
              <Input label="Timezone" value={restaurant.timezone} onChange={(e) => setRestaurant({ ...restaurant, timezone: e.target.value })} />
            </div>
          </Panel>

          <Panel className="p-6 space-y-4">
            <h2 className="text-base font-semibold">GST & Service Charge Rules</h2>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={settings.gstEnabled} onChange={(e) => setSettings({ ...settings, gstEnabled: e.target.checked })} />
              Enable GST calculation on bills
            </label>
            <div className="grid grid-cols-3 gap-3">
              <Input label="CGST %" value={settings.cgstPercent} onChange={(e) => setSettings({ ...settings, cgstPercent: e.target.value })} />
              <Input label="SGST %" value={settings.sgstPercent} onChange={(e) => setSettings({ ...settings, sgstPercent: e.target.value })} />
              <Input label="Service Charge %" value={settings.serviceChargePercent} onChange={(e) => setSettings({ ...settings, serviceChargePercent: e.target.value })} />
            </div>
          </Panel>

          <Panel className="p-6 space-y-4">
            <h2 className="text-base font-semibold">Direct Restaurant UPI QR & Customer Menu</h2>
            <Input label="Merchant UPI ID" placeholder="restaurant@okaxis" value={settings.upiId} onChange={(e) => setSettings({ ...settings, upiId: e.target.value })} />
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium">Upload Merchant UPI QR Image</span>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setSettings({ ...settings, upiQrDataUrl: await fileToDataUrl(f) });
                }}
                className="text-xs"
              />
            </label>
            {settings.upiQrDataUrl && (
              <img src={settings.upiQrDataUrl} alt="Merchant UPI QR" className="w-32 h-32 object-contain border rounded-lg p-1 bg-white" />
            )}
            <Input label="Customer Menu Notice" value={settings.customerMenuNotice} onChange={(e) => setSettings({ ...settings, customerMenuNotice: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={settings.requireGuestPhone} onChange={(e) => setSettings({ ...settings, requireGuestPhone: e.target.checked })} />
              Require guest phone number for table QR orders
            </label>
          </Panel>

          <Button type="submit" size="lg">Save All Settings</Button>
        </form>
      )}

      {mode === 'subscription' && subData && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Workspace Subscription</h1>
          <Panel className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#635D56] dark:text-[#A8A096]">Active Plan</div>
              <div className="text-xl font-bold">{subData.plan.name}</div>
              <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
                Status: {subData.subscription.status} · Cycle: {subData.subscription.billingCycle}
                {subData.subscription.renewsAt ? ` · Renews ${subData.subscription.renewsAt.slice(0, 10)}` : ''}
              </div>
            </div>
            <div className="text-xs text-[#635D56] dark:text-[#A8A096]">
              Payment gateway automation is staged for V2; plan changes record an invoice for manual activation.
            </div>
          </Panel>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {subData.availablePlans.map((p) => (
              <Panel key={p.id} className="p-4 flex flex-col justify-between gap-4">
                <div>
                  <div className="font-semibold">{p.name}</div>
                  <div className="font-mono-tabular text-lg font-bold mt-1">{formatInr(p.monthlyInr)}/mo</div>
                </div>
                <Button
                  size="sm"
                  variant={p.id === subData.plan.id ? 'secondary' : 'primary'}
                  disabled={p.id === subData.plan.id}
                  onClick={async () => {
                    await apiRequest('/tenant/subscription/change', {
                      method: 'POST',
                      body: { planId: p.id, billingCycle: BillingCycle.MONTHLY },
                    });
                    setMsg(`Plan change to ${p.name} requested.`);
                    load();
                  }}
                >
                  {p.id === subData.plan.id ? 'Current Plan' : 'Switch Plan'}
                </Button>
              </Panel>
            ))}
          </div>

          <Panel className="p-5 space-y-3">
            <h2 className="text-base font-semibold">Subscription History</h2>
            {subData.history.map((h) => (
              <div key={h.id} className="py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26] text-sm flex justify-between">
                <div>
                  <div className="font-medium">{h.event} · {h.planName}</div>
                  <div className="text-xs text-[#635D56] dark:text-[#A8A096]">{h.notes}</div>
                </div>
                <span className="font-mono-tabular text-xs">{h.createdAt.slice(0, 10)}</span>
              </div>
            ))}
          </Panel>
        </div>
      )}
    </div>
  );
}
