import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Button, Input, Notice } from '../../components/ui';
import { signIn, useSession } from '../../lib/session';
import { AuthLayout, textLink } from './AuthLayout';
import { PasswordInput } from './PasswordInput';

export default function Login() {
  const { me } = useSession();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (me) return <Navigate to={from ?? (me.is_admin && !me.workspaces.length ? '/admin' : '/app')} replace />;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await signIn(String(form.get('email')).trim().toLowerCase(), String(form.get('password')));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Sign in" hint="Use the email your restaurant was set up with." footer={<>New to RasoiOS? <Link to="/register" className={textLink}>Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <Input label="Email" name="email" type="email" autoComplete="username" required autoFocus />
        <PasswordInput label="Password" name="password" autoComplete="current-password" />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Sign in
        </Button>
        <p className="text-center text-sm text-soft">
          Forgot your password? Staff can ask the restaurant owner. Owners can <Link to="/contact" className={textLink}>contact us</Link>.
        </p>
      </form>
    </AuthLayout>
  );
}
