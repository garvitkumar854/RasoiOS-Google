import { Button } from '../../components/ui';
import { useSession } from '../../lib/session';
import { AuthLayout } from './AuthLayout';

export default function Waiting() {
  const { me, refresh, signOut } = useSession();
  const disabled = me?.profile.status === 'DISABLED';
  return (
    <AuthLayout
      title={disabled ? 'This account is turned off' : 'Waiting for approval'}
      hint={disabled ? 'Please contact support if you think this is a mistake.' : `We are checking the account for ${me?.profile.email}. You can set up your restaurant as soon as it is approved.`}
    >
      <div className="flex gap-2">
        {!disabled && <Button onClick={() => void refresh()}>Check again</Button>}
        <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
      </div>
    </AuthLayout>
  );
}
