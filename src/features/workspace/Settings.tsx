import { FormEvent, ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Restaurant, RestaurantSettings } from '../../../shared/types';
import { ImagePicker } from '../../components/ImagePicker';
import { Button, Input, Loaded, Notice, PageHeader, Section, Segmented, Select, Switch, Textarea, Toggle } from '../../components/ui';
import { PlanLock } from '../../components/Upgrade';
import { useAction, useRestaurant } from '../../lib/data';
import { removeImage } from '../../lib/media';
import { useSession, useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';
import { readableOn } from '../../lib/theme';

const TABS = { restaurant: 'Restaurant', tax: 'Tax and receipts', payments: 'UPI payments', qr: 'QR menu', hours: 'Opening hours' };
type Tab = keyof typeof TABS;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface Props {
  restaurant: Restaurant;
  settings: RestaurantSettings;
}

function useSave() {
  const { rid, readOnly } = useWorkspace();
  const { refresh } = useSession();
  const restaurant = useAction((f: Partial<Restaurant>) => run(supabase.from('restaurants').update(f).eq('id', rid)), { refresh: ['restaurant', 'dashboard'], success: 'Saved', onDone: () => void refresh() });
  const settings = useAction((f: Partial<RestaurantSettings>) => run(supabase.from('restaurant_settings').update(f).eq('restaurant_id', rid)), { refresh: ['restaurant', 'dashboard'], success: 'Saved' });
  return { rid, readOnly, restaurant, settings };
}

const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  return (k: string) => String(f.get(k) ?? '').trim();
};

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) in TABS ? (params.get('tab') as Tab) : 'restaurant';
  const query = useRestaurant();
  return (
    <>
      <PageHeader title="Settings" />
      <Segmented label="Section" className="mb-5 w-fit" value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} options={(Object.keys(TABS) as Tab[]).map((t) => ({ value: t, label: TABS[t] }))} />
      <div className="max-w-3xl">
        <Loaded query={query}>{(d) => ({ restaurant: <RestaurantForm {...d} />, tax: <TaxForm {...d} />, payments: <PaymentsForm {...d} />, qr: <QrForm {...d} />, hours: <HoursForm {...d} /> })[tab]}</Loaded>
      </div>
    </>
  );
}

const Form = ({ title, hint, busy, onSubmit, children }: { title: string; hint?: string; busy: boolean; onSubmit: (e: FormEvent<HTMLFormElement>) => void; children: ReactNode }) => {
  const { readOnly } = useWorkspace();
  return (
    <Section title={title} hint={hint}>
      <form onSubmit={onSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
        <Button type="submit" className="mt-6" loading={busy} disabled={readOnly}>Save changes</Button>
      </form>
    </Section>
  );
};

function RestaurantForm({ restaurant: r }: Props) {
  const { rid, restaurant } = useSave();
  return (
    <Form
      title="Restaurant details"
      hint="Shown on the QR menu and printed on receipts."
      busy={restaurant.isPending}
      onSubmit={(e) => {
        const v = values(e);
        restaurant.mutate({ name: v('name'), description: v('description'), phone: v('phone'), email: v('email'), address: v('address'), city: v('city'), state: v('state'), postal_code: v('postal_code'), gstin: v('gstin').toUpperCase(), timezone: v('timezone') });
      }}
    >
      <div className="sm:col-span-2">
        <ImagePicker label="Logo" hint="A square image works best." kind="logo" folder={`${rid}/brand`} value={r.logo_path} onChange={(logo_path) => restaurant.mutate({ logo_path }, { onSuccess: () => removeImage(r.logo_path), onError: () => removeImage(logo_path) })} />
      </div>
      <Input label="Name" name="name" defaultValue={r.name} required minLength={2} maxLength={120} />
      <Input label="Short description" name="description" placeholder="North Indian, since 1998" defaultValue={r.description} maxLength={400} />
      <Input label="Phone" name="phone" type="tel" defaultValue={r.phone} />
      <Input label="Email" name="email" type="email" defaultValue={r.email} />
      <Input wrapClass="sm:col-span-2" label="Address" name="address" defaultValue={r.address} />
      <Input label="City" name="city" defaultValue={r.city} />
      <Input label="State" name="state" defaultValue={r.state} />
      <Input label="PIN code" name="postal_code" inputMode="numeric" defaultValue={r.postal_code} maxLength={6} />
      <Input label="GSTIN" name="gstin" className="uppercase" defaultValue={r.gstin} maxLength={15} />
      <Select label="Timezone" name="timezone" defaultValue={r.timezone} hint="Decides when a day starts in reports.">
        {[...new Set([r.timezone, 'Asia/Kolkata', 'Asia/Kathmandu', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London'])].map((z) => <option key={z} value={z}>{z.replace('_', ' ')}</option>)}
      </Select>
    </Form>
  );
}

function TaxForm({ settings: s }: Props) {
  const { settings } = useSave();
  const [gst, setGst] = useState(s.gst_enabled);
  return (
    <Form
      title="Tax and receipts"
      hint="Changes apply to new bills. Bills already made stay as they are."
      busy={settings.isPending}
      onSubmit={(e) => {
        const v = values(e);
        settings.mutate({
          gst_enabled: gst,
          ...(gst && { cgst_percent: Number(v('cgst')), sgst_percent: Number(v('sgst')) }),
          service_charge_percent: Number(v('service')),
          receipt_header: v('header'),
          receipt_footer: v('footer'),
          receipt_width: Number(v('width')) as 58 | 80,
        });
      }}
    >
      <div className="sm:col-span-2"><Switch label="Charge GST" hint="Added on top of menu prices." checked={gst} onChange={setGst} /></div>
      {gst && <Input label="CGST %" name="cgst" type="number" min={0} max={50} step="0.01" defaultValue={s.cgst_percent} required />}
      {gst && <Input label="SGST %" name="sgst" type="number" min={0} max={50} step="0.01" defaultValue={s.sgst_percent} required />}
      <Input label="Service charge %" name="service" type="number" min={0} max={50} step="0.01" defaultValue={s.service_charge_percent} required hint="Use 0 for none. Guests may ask for it to be removed." />
      <Select label="Receipt paper" name="width" defaultValue={s.receipt_width}><option value={80}>80 mm</option><option value={58}>58 mm</option></Select>
      <Input label="Name on the receipt" name="header" defaultValue={s.receipt_header} maxLength={200} hint="Leave empty to use the restaurant name." />
      <Input label="Message at the bottom" name="footer" defaultValue={s.receipt_footer} maxLength={200} />
    </Form>
  );
}

function PaymentsForm({ settings: s }: Props) {
  const { rid, settings } = useSave();
  return (
    <Form
      title="UPI payments"
      hint="Guests pay straight to you. RasoiOS never touches the money."
      busy={settings.isPending}
      onSubmit={(e) => settings.mutate({ upi_id: values(e)('upi') })}
    >
      <Input wrapClass="sm:col-span-2" label="UPI ID" name="upi" placeholder="yourname@bank" defaultValue={s.upi_id} maxLength={120} pattern="[A-Za-z0-9._\-]{2,}@[A-Za-z0-9.\-]{2,}" title="It looks like name@bank" hint="Guests and receipts get a QR code with the exact amount filled in." />
      <div className="sm:col-span-2">
        <ImagePicker label="Your own UPI QR (optional)" hint="Only needed if you have no UPI ID. The amount is not filled in." kind="qr" folder={`${rid}/brand`} value={s.upi_qr_path} onChange={(upi_qr_path) => settings.mutate({ upi_qr_path }, { onSuccess: () => removeImage(s.upi_qr_path), onError: () => removeImage(upi_qr_path) })} />
      </div>
      <div className="sm:col-span-2"><Notice tone="neutral">When a guest taps "I have paid", the bill is marked "Check UPI". It is paid only after your staff confirm it.</Notice></div>
    </Form>
  );
}

const COLOURS = ['#C2410C', '#B91C1C', '#A16207', '#15803D', '#0F766E', '#1D4ED8', '#7E22CE', '#1C1917'];

function QrForm({ settings: s }: Props) {
  const { settings } = useSave();
  const { has } = useWorkspace();
  const [on, setOn] = useState({ qr_ordering_enabled: s.qr_ordering_enabled, require_guest_phone: s.require_guest_phone, waiter_call_enabled: s.waiter_call_enabled });
  const [color, setColor] = useState(s.brand_color);
  return (
    <Form title="QR menu" busy={settings.isPending} onSubmit={(e) => settings.mutate({ ...on, brand_color: color, menu_notice: values(e)('notice') })}>
      <div className="space-y-4 sm:col-span-2">
        <Switch label="Accept QR orders" hint="Turn off during a rush. Guests can still read the menu." checked={on.qr_ordering_enabled} onChange={(v) => setOn({ ...on, qr_ordering_enabled: v })} />
        <Switch label="Ask for a phone number" hint="Guests cannot order without one." checked={on.require_guest_phone} onChange={(v) => setOn({ ...on, require_guest_phone: v })} />
        {has('waiter_call') ? (
          <Switch label="Call-waiter button" hint="Guests can ask for a waiter, water, cutlery or the bill. Staff hear a sound and see the table." checked={on.waiter_call_enabled} onChange={(v) => setOn({ ...on, waiter_call_enabled: v })} />
        ) : (
          <div className="flex items-center justify-between gap-4 text-sm">
            <span><span className="font-medium">Call-waiter button</span><span className="block text-xs text-soft">Guests ask for a waiter, water or the bill from their phone.</span></span>
            <PlanLock feature="waiter_call" />
          </div>
        )}
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">Menu colour {!has('branding') && <PlanLock feature="branding" />}</p>
          {!has('branding') && <p className="-mt-1 mb-2 text-xs text-soft">You can choose it now. Guests see it once your plan includes your brand.</p>}
          <div className="flex flex-wrap items-center gap-2">
            {COLOURS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c.toLowerCase() === color.toLowerCase()} onClick={() => setColor(c)} className="size-9 rounded-full ring-offset-2 ring-offset-surface aria-pressed:ring-2 aria-pressed:ring-ink" style={{ background: c }} />
            ))}
            <input type="color" aria-label="Another colour" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border bg-surface p-1" />
            <span className="ml-2 rounded-lg px-4 py-2 text-sm font-medium" style={{ background: color, color: readableOn(color) }}>Add to order</span>
          </div>
        </div>
        <Textarea label="Notice at the top of the menu" name="notice" rows={2} maxLength={250} placeholder="Happy hour 4 to 6 pm. Please tell us about allergies." defaultValue={s.menu_notice} />
      </div>
    </Form>
  );
}

function HoursForm({ settings: s }: Props) {
  const { settings } = useSave();
  const [always, setAlways] = useState(!Object.keys(s.opening_hours).length);
  const [hours, setHours] = useState(always ? Object.fromEntries(DAYS.map((_, i) => [i + 1, ['11:00', '23:00'] as [string, string]])) : s.opening_hours);
  const set = (d: number, v: [string, string] | null) => setHours(Object.fromEntries(Object.entries({ ...hours, [d]: v }).filter(([, x]) => x)) as typeof hours);
  return (
    <Form title="Opening hours" hint="Outside these hours guests can read the QR menu but not order. Staff can always take orders." busy={settings.isPending} onSubmit={(e) => { e.preventDefault(); settings.mutate({ opening_hours: always ? {} : hours }); }}>
      <div className="space-y-4 sm:col-span-2">
        <Switch label="QR ordering is always open" checked={always} onChange={setAlways} />
        {!always && (
          <ul className="divide-y">
            {DAYS.map((name, i) => {
              const d = i + 1;
              const h = hours[d];
              return (
                <li key={name} className="flex min-h-14 flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-24 font-medium">{name}</span>
                  <Toggle aria-label={`Open on ${name}`} checked={Boolean(h)} onChange={(v) => set(d, v ? ['11:00', '23:00'] : null)} />
                  {h ? (
                    <span className="flex items-center gap-2">
                      {([0, 1] as const).map((k) => (
                        <input key={k} type="time" required aria-label={`${name} ${k ? 'closes' : 'opens'}`} className="h-9 rounded-lg border bg-surface px-2" value={h[k]} onChange={(e) => e.target.value && set(d, k ? [h[0], e.target.value] : [e.target.value, h[1]])} />
                      ))}
                      {h[1] <= h[0] && <span className="text-xs text-soft">next day</span>}
                    </span>
                  ) : (
                    <span className="text-soft">Closed</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Form>
  );
}
