import { CheckCircle2 } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { registerSchema } from '../../../shared/schemas';
import { Button, buttonClass, Input, Notice } from '../../components/ui';
import { api } from '../../lib/supabase';
import { AuthLayout, textLink } from './AuthLayout';
import { PasswordInput } from './PasswordInput';

export default function Register() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = registerSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!input.success) return setError(input.error.issues[0].message);
    setBusy(true);
    setError('');
    try {
      await api('/register', input.data);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <AuthLayout title="Account created" hint="We check every new account before it opens.">
        <div className="flex gap-3 text-sm">
          <CheckCircle2 className="size-5 shrink-0 text-good" />
          <p>Once we approve it, sign in with the same email and password to set up your restaurant. We do not send an email, so please check back here.</p>
        </div>
        <Link to="/login" className={buttonClass('primary', 'lg', 'mt-6 w-full')}>Go to sign in</Link>
      </AuthLayout>
    );

  return (
    <AuthLayout title="Create your account" hint="For restaurant owners. Staff accounts are added by the owner." footer={<>Already have an account? <Link to="/login" className={textLink}>Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <Input label="Your full name" name="full_name" autoComplete="name" required autoFocus />
        <Input label="Email" name="email" type="email" autoComplete="email" required />
        <Input label="Mobile number" name="phone" type="tel" autoComplete="tel" required />
        <PasswordInput label="Password" name="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Create account
        </Button>
        <p className="text-center text-xs text-soft">
          By creating an account you agree to the <Link to="/terms" className={textLink}>terms</Link> and <Link to="/privacy" className={textLink}>privacy policy</Link>.
        </p>
      </form>
    </AuthLayout>
  );
}
