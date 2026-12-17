import { FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ImagePicker } from '../../components/ImagePicker';
import { Button, Input, Notice, PageHeader, Section, Switch } from '../../components/ui';
import { useAction } from '../../lib/data';
import { removeImage } from '../../lib/media';
import { useSession } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';
import { useTheme } from '../../lib/theme';
import { setPassword } from '../auth/ChangePassword';
import { PasswordInput } from '../auth/PasswordInput';

export default function Profile() {
  const { me, refresh, signOut } = useSession();
  const { dark, toggle } = useTheme();
  const p = me!.profile;
  const [error, setError] = useState('');
  const save = useAction((f: object) => run(supabase.from('profiles').update(f).eq('id', p.id)), { refresh: ['me', 'staff'], success: 'Saved' });
  const password = useAction(setPassword, { success: 'Password changed' });

  function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (f.get('password') !== f.get('again')) return setError('The two passwords do not match.');
    setError('');
    password.mutate(String(f.get('password')), { onSuccess: () => { form.reset(); void refresh(); } });
  }

  return (
    <>
      <PageHeader title="Your profile" hint={p.email} />
      <div className="max-w-2xl space-y-5">
        <Section title="About you">
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              save.mutate({ full_name: String(f.get('name')).trim(), phone: String(f.get('phone')).trim() });
            }}
          >
            <div className="sm:col-span-2">
              <ImagePicker round label="Photo" kind="avatar" folder={`avatars/${p.id}`} value={p.avatar_path} onChange={(avatar_path) => save.mutate({ avatar_path }, { onSuccess: () => removeImage(p.avatar_path), onError: () => removeImage(avatar_path) })} />
            </div>
            <Input label="Full name" name="name" defaultValue={p.full_name} required minLength={2} maxLength={100} autoComplete="name" />
            <Input label="Mobile number" name="phone" type="tel" defaultValue={p.phone} maxLength={20} autoComplete="tel" />
            <Button type="submit" className="w-fit" loading={save.isPending}>Save changes</Button>
          </form>
        </Section>
        <Section title="Password">
          <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
            {error && <div className="sm:col-span-2"><Notice tone="bad">{error}</Notice></div>}
            <PasswordInput label="New password" name="password" autoComplete="new-password" minLength={8} maxLength={72} />
            <PasswordInput label="New password again" name="again" autoComplete="new-password" minLength={8} maxLength={72} />
            <Button type="submit" className="w-fit" loading={password.isPending}>Change password</Button>
          </form>
        </Section>
        <Section title="This device">
          <Switch label="Dark theme" checked={dark} onChange={toggle} />
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
            <Button variant="ghost" onClick={() => void supabase.auth.signOut({ scope: 'others' }).then(({ error: e }) => (e ? toast.error('Could not sign out the other devices.') : toast.success('Signed out on every other device')))}>Sign out everywhere else</Button>
          </div>
        </Section>
      </div>
    </>
  );
}
