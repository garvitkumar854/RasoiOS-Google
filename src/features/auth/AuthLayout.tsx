import { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from '../../components/Logo';

/** One centred column. Used by every screen that comes before the workspace. */
export const AuthLayout = ({ title, hint, children, footer, wide }: { title: string; hint?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) => (
  <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center">
    <Link to="/" aria-label="RasoiOS home">
      <Logo />
    </Link>
    <main className={`mt-8 w-full rounded-2xl border bg-surface p-5 sm:p-8 ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
      <h1 className="text-2xl font-bold">{title}</h1>
      {hint && <p className="mt-1.5 text-sm text-soft">{hint}</p>}
      <div className="mt-6">{children}</div>
    </main>
    {footer && <p className="mt-6 text-sm text-soft">{footer}</p>}
  </div>
);

export const textLink = 'font-medium text-brand underline-offset-4 hover:underline';
