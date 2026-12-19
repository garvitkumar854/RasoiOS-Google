import { BarChart3, Check, ChefHat, ConciergeBell, QrCode, ReceiptText } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/ui';
import { Accent } from './parts';

/** Pages that are only text. Edit the words here. */

const FEATURES: { title: string; icon: typeof QrCode; points: string[] }[] = [
  { title: 'QR menu and ordering', icon: QrCode, points: ['A separate code for every table', 'Photos, sizes, add-ons and notes', 'English and Hindi names', 'Veg-only filter and search', 'Your logo and colour', 'Opening hours, and a pause button for busy evenings'] },
  { title: 'Call the waiter', icon: ConciergeBell, points: ['Waiter, water, cutlery or the bill in one tap', 'A chime and the table number for staff', 'Guests see when someone is on the way', 'Reminders if nobody answers', 'Turn it off any time in Settings', 'Calling tables glow on the floor view'] },
  { title: 'Orders and kitchen', icon: ChefHat, points: ['New orders appear at once, with a sound', 'Waiting time on every ticket', 'Totals by dish, so you can cook together', 'Waiters order from any phone', 'Cancel with a reason', 'Mark items sold out in one tap'] },
  { title: 'Billing', icon: ReceiptText, points: ['CGST, SGST and service charge', 'Offer codes with dates and minimum order', 'Cash, UPI and card, or a mix', 'UPI QR with the exact amount', '58 mm and 80 mm receipts', 'Invoice numbers without gaps'] },
  { title: 'Running the business', icon: BarChart3, points: ['Today compared with yesterday and last week', 'Busy hours and best sellers', 'Exports for your accountant', 'Roles for managers, cashiers, waiters and chefs', 'Repeat customers', 'Backups you can download and restore'] },
];

export const Features = () => (
  <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
    <div className="max-w-2xl animate-up">
      <p className="text-sm font-semibold text-brand">Features</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">Everything a busy floor <Accent>needs</Accent></h1>
      <p className="mt-4 text-lg text-soft">It runs in the browser on the phones, tablets and computers you already have.</p>
    </div>
    <div className="mt-12 grid gap-4 md:grid-cols-2">
      {FEATURES.map((f) => (
        <section key={f.title} className="rounded-3xl border bg-surface p-6 shadow-xs">
          <h2 className="flex items-center gap-3 text-xl font-bold"><span className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand"><f.icon className="size-5" /></span>{f.title}</h2>
          <ul className="mt-5 grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">{f.points.map((p) => <li key={p} className="flex gap-2 text-soft"><Check className="mt-0.5 size-4 shrink-0 text-good" /> {p}</li>)}</ul>
        </section>
      ))}
    </div>
    <div className="mt-10 flex flex-wrap gap-3">
      <Link to="/register" className={buttonClass('primary', 'lg')}>Start free</Link>
      <Link to="/pricing" className={buttonClass('secondary', 'lg')}>Compare plans</Link>
    </div>
  </div>
);

const Article = ({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) => (
  <article className="mx-auto max-w-2xl px-4 py-16 sm:px-6 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_p]:mt-3 [&_p]:leading-relaxed [&_p]:text-soft">
    <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
    {updated && <p className="text-sm">Last updated {updated}</p>}
    {children}
  </article>
);

export const About = () => (
  <Article title="About RasoiOS">
    <p>RasoiOS is made for independent restaurants in India that want QR ordering, a kitchen board and proper GST bills without giving away a share of every order.</p>
    <h2>What we promise</h2>
    <p>A flat price. We take no commission on orders or payments.</p>
    <p>Your money goes straight to you. UPI payments are made to your own UPI ID.</p>
    <p>Your data is yours. Each restaurant's data is kept apart, and you can download all of it at any time.</p>
  </Article>
);

export const Terms = () => (
  <Article title="Terms" updated="17 December 2026">
    <h2>Your account</h2>
    <p>We check every new account before it opens. Keep your password private, give each staff member their own account, and turn off access when someone leaves.</p>
    <h2>Plans and payment</h2>
    <p>A free trial is offered once for each owner. Paid plans start when we confirm your payment and last for the period you paid for. If a plan ends, the workspace becomes read-only after a short extra period. We do not delete your data because a plan has ended.</p>
    <h2>Your guests' payments</h2>
    <p>Guests pay you directly. RasoiOS does not receive, hold or refund those payments. You are responsible for checking that a payment has reached you.</p>
    <h2>Tax and food information</h2>
    <p>RasoiOS works out tax from the rates you enter. Check your rates, invoices and returns with your accountant. You are responsible for prices, descriptions, food types and allergy information on your menu.</p>
    <h2>Fair use</h2>
    <p>Do not use RasoiOS to break the law, to disturb other restaurants or to try to open data that is not yours. We may suspend an account that does.</p>
    <h2>Availability</h2>
    <p>We work to keep RasoiOS running, but we cannot promise it will never be interrupted. Download backups regularly and have a way to take orders on paper.</p>
  </Article>
);

export const Privacy = () => (
  <Article title="Privacy" updated="17 December 2026">
    <h2>What we keep</h2>
    <p>For restaurant accounts: name, email, phone, password (stored only as a secure hash) and an optional photo. For guests: the name and phone number they choose to enter, and what they ordered.</p>
    <h2>Why</h2>
    <p>To run the restaurant's orders and bills, to show owners their own reports and to help with support. We do not sell this data or use it for advertising.</p>
    <h2>Who can see it</h2>
    <p>Guest details are visible only to the restaurant the guest ordered from. The platform team can see how each restaurant's account is doing, and opens restaurant data only when support or the law requires it. Our hosting providers, Supabase and Vercel, store and deliver it for us.</p>
    <h2>On your device</h2>
    <p>We save your sign-in, theme and recent orders in the browser. We use no advertising or tracking cookies.</p>
    <h2>How long</h2>
    <p>Data stays until the restaurant removes it or asks us to delete the workspace. Deleting a workspace removes its menu, orders, customers and files. We keep our own payment records, and a scrambled form of the owner's email so that a free trial is used only once.</p>
    <h2>Your choices</h2>
    <p>Guests can ask the restaurant to correct or remove their details. Owners can <Link to="/contact" className="font-medium text-brand underline underline-offset-4">contact us</Link> about their account.</p>
  </Article>
);
