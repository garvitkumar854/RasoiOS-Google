import { FormEvent, useState } from 'react';
import { Button, Notice } from '../../components/ui';
import { useSession } from '../../lib/session';
import { rpc, supabase } from '../../lib/supabase';
import { AuthLayout } from './AuthLayout';
import { PasswordInput } from './PasswordInput';

export async function setPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password') throw new Error('Choose a password that is different from the current one.');
    if (error.code === 'weak_password') throw new Error('Please choose a stronger password.');
    if (error.code === 'reauthentication_needed') throw new Error('For safety, sign out, sign in again and then change the password.');
    throw new Error('The password could not be changed. Please try again.');
  }
  await rpc('password_changed');
}

export default function ChangePassword() {
  const { refresh, signOut } = useSession();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get('password') !== form.get('again')) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await setPassword(String(form.get('password')));
      await refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Choose your own password" hint="You signed in with a temporary password. Replace it to continue.">
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <PasswordInput label="New password" name="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." autoFocus />
        <PasswordInput label="New password again" name="again" autoComplete="new-password" minLength={8} maxLength={72} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save and continue</Button>
        <Button variant="ghost" className="w-full" onClick={() => void signOut()}>Sign out</Button>
      </form>
    </AuthLayout>
  );
}
