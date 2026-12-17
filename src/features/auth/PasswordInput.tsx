import { Eye, EyeOff } from 'lucide-react';
import { ComponentProps, useState } from 'react';
import { Input } from '../../components/ui';

export function PasswordInput(props: ComponentProps<typeof Input>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input type={shown ? 'text' : 'password'} required className="pr-11" {...props} />
      <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute top-[1.625rem] right-0 grid size-10 place-items-center text-soft hover:text-ink">
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}
