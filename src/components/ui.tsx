import { AlertTriangle, Check, ChevronDown, Loader2, Minus, Plus, X } from 'lucide-react';
import { AlertDialog, Dialog as RDialog, DropdownMenu, Switch as RSwitch } from 'radix-ui';
import { ButtonHTMLAttributes, ComponentProps, InputHTMLAttributes, ReactNode, useId, useState } from 'react';
import type { FoodType } from '../../shared/types';
import { cn } from '../lib/format';
import { mediaUrl } from '../lib/media';

// ----------------------------------------------------------------- buttons

const buttonVariants = {
  primary: 'bg-brand text-on-brand hover:bg-brand-strong',
  secondary: 'border bg-surface text-ink hover:bg-sunken',
  ghost: 'text-soft hover:bg-sunken hover:text-ink',
  danger: 'border border-bad/30 bg-bad-tint text-bad hover:border-bad',
};
const buttonSizes = { sm: 'h-9 px-3 text-sm', md: 'h-10 px-4 text-sm', lg: 'h-12 px-5 text-base', icon: 'size-10' };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof buttonVariants;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
}

export const buttonClass = (variant: keyof typeof buttonVariants = 'primary', size: keyof typeof buttonSizes = 'md', className = '') =>
  cn('inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0', buttonVariants[variant], buttonSizes[size], className);

export function Button({ variant, size, loading, className, children, disabled, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} className={buttonClass(variant, size, className)} {...props}>
      {loading && <Loader2 className="animate-spin" />}
      {children}
    </button>
  );
}

/** A button that only shows an icon always needs a name for screen readers. */
export const IconButton = ({ label, variant = 'ghost', ...props }: ButtonProps & { label: string }) => <Button variant={variant} size="icon" aria-label={label} title={label} {...props} />;

// ------------------------------------------------------------------- forms

const control = 'w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-soft/70 focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25 disabled:opacity-60';

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-soft">{hint}</p>}
    </div>
  );
}

type Labelled = { label: string; hint?: ReactNode; wrapClass?: string };

export const Input = ({ label, hint, wrapClass, className, ...props }: InputHTMLAttributes<HTMLInputElement> & Labelled) => (
  <Field label={label} hint={hint} className={wrapClass}>
    {(id) => <input id={id} className={cn(control, 'h-10', className)} {...props} />}
  </Field>
);

export const Textarea = ({ label, hint, wrapClass, className, ...props }: ComponentProps<'textarea'> & Labelled) => (
  <Field label={label} hint={hint} className={wrapClass}>
    {(id) => <textarea id={id} rows={3} className={cn(control, 'py-2', className)} {...props} />}
  </Field>
);

export const Select = ({ label, hint, wrapClass, className, children, ...props }: ComponentProps<'select'> & Labelled) => (
  <Field label={label} hint={hint} className={wrapClass}>
    {(id) => (
      <div className="relative">
        <select id={id} className={cn(control, 'h-10 appearance-none pr-9', className)} {...props}>
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute top-3 right-3 size-4 text-soft" />
      </div>
    )}
  </Field>
);

export function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-soft">{hint}</span>}
      </label>
      <Toggle id={id} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

export const Toggle = ({ onChange, ...props }: { id?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; 'aria-label'?: string }) => (
  <RSwitch.Root onCheckedChange={onChange} className="h-6 w-10 shrink-0 rounded-full bg-soft/35 p-0.5 transition-colors data-[state=checked]:bg-good disabled:opacity-50 dark:data-[state=checked]:bg-good/70" {...props}>
    <RSwitch.Thumb className="block size-5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4" />
  </RSwitch.Root>
);

export function Stepper({ value, onChange, min = 0, label }: { value: number; onChange: (n: number) => void; min?: number; label: string }) {
  const btn = 'grid size-9 place-items-center rounded-md hover:bg-sunken disabled:opacity-40';
  return (
    <div className="inline-flex items-center rounded-lg border bg-surface" role="group" aria-label={label}>
      <button type="button" className={btn} aria-label="Less" disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus className="size-4" />
      </button>
      <span className="min-w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} aria-label="More" disabled={value >= 50} onClick={() => onChange(value + 1)}>
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn('no-scrollbar flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-sunken p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className="h-8 rounded-md px-3 text-sm font-medium whitespace-nowrap text-soft transition-colors hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ layout

export const Card = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('rounded-xl border bg-surface', className)} {...props} />;

export function Section({ title, hint, action, children, className }: { title: string; hint?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-4 sm:p-5', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {hint && <p className="text-sm text-soft">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export const PageHeader = ({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
      {hint && <p className="mt-1 text-sm text-soft">{hint}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

const tones = {
  neutral: 'bg-sunken text-soft',
  good: 'bg-good-tint text-good',
  warn: 'bg-warn-tint text-warn',
  bad: 'bg-bad-tint text-bad',
  brand: 'bg-brand-tint text-brand',
};
export type Tone = keyof typeof tones;

export const Badge = ({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3', tones[tone], className)}>{children}</span>
);

export const Notice = ({ tone = 'warn', children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) => (
  <div role="status" className={cn('flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm', tones[tone])}>
    <div>{children}</div>
    {action}
  </div>
);

export function Avatar({ name, path, className }: { name: string; path?: string | null; className?: string }) {
  const url = mediaUrl(path);
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className={cn('grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-tint text-xs font-semibold text-brand', className)} aria-hidden>
      {url ? <img src={url} alt="" className="size-full object-cover" /> : initials}
    </span>
  );
}

/** The square veg / egg / non-veg symbol used on menus in India, with a name for screen readers. */
export function FoodMark({ type }: { type: FoodType }) {
  const [colour, label] = { VEG: ['border-green-700 text-green-700 dark:border-green-400 dark:text-green-400', 'Veg'], EGG: ['border-amber-600 text-amber-600', 'Contains egg'], NON_VEG: ['border-red-700 text-red-700 dark:border-red-400 dark:text-red-400', 'Non-veg'] }[type];
  return (
    <span role="img" aria-label={label} title={label} className={cn('grid size-4 shrink-0 place-items-center rounded-[3px] border-[1.5px]', colour)}>
      {type === 'NON_VEG' ? <span className="border-x-4 border-b-[7px] border-x-transparent border-b-current" /> : <span className="size-2 rounded-full bg-current" />}
    </span>
  );
}

// ------------------------------------------------------------------ states

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-lg bg-sunken', className)} />;

export const SkeletonRows = ({ rows = 5 }: { rows?: number }) => (
  <div className="space-y-2" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <Skeleton key={i} className="h-16" />
    ))}
  </div>
);

export const Empty = ({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
    {icon && <div className="mb-3 text-soft [&_svg]:size-7">{icon}</div>}
    <p className="font-semibold">{title}</p>
    {children && <p className="mt-1 max-w-sm text-sm text-soft">{children}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const ErrorState = ({ error, retry }: { error: Error; retry?: () => void }) => (
  <Empty icon={<AlertTriangle />} title="This could not be loaded" action={retry && <Button variant="secondary" onClick={retry}>Try again</Button>}>
    {error.message}
  </Empty>
);

/** Loading, error and ready states for a query, so every screen handles all three the same way. */
export function Loaded<T>({ query, children, skeleton }: { query: { data: T | undefined; error: Error | null; refetch: () => unknown }; children: (data: T) => ReactNode; skeleton?: ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <>{skeleton ?? <SkeletonRows />}</>;
}

export const Spinner = () => (
  <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading">
    <Loader2 className="size-6 animate-spin text-brand" />
  </div>
);

// ---------------------------------------------------------------- overlays

/** Centred on large screens, a bottom sheet on phones. */
export function Dialog({ open, onClose, title, hint, children, footer, wide }: { open: boolean; onClose: () => void; title: string; hint?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <RDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 animate-in bg-black/45" />
        <RDialog.Content
          {...(!hint && { 'aria-describedby': undefined })}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] animate-up flex-col rounded-t-2xl border bg-surface shadow-xl sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[88dvh] sm:rounded-2xl',
            wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
            <div>
              <RDialog.Title className="text-lg font-semibold">{title}</RDialog.Title>
              {hint && <RDialog.Description className="text-sm text-soft">{hint}</RDialog.Description>}
            </div>
            <RDialog.Close className="-m-2 rounded-lg p-2 text-soft hover:bg-sunken hover:text-ink" aria-label="Close">
              <X className="size-5" />
            </RDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** Asks before anything that cannot be undone. */
export function Confirm({ trigger, title, children, action, onConfirm }: { trigger: ReactNode; title: string; children: ReactNode; action: string; onConfirm: () => Promise<unknown> | void }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] animate-in bg-black/45" />
        <AlertDialog.Content className="fixed inset-0 z-[70] m-auto h-fit w-[calc(100%-2rem)] max-w-md animate-up rounded-2xl border bg-surface p-5 shadow-xl">
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-sm text-soft">{children}</div>
          </AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <AlertDialog.Cancel className={buttonClass('secondary')}>Go back</AlertDialog.Cancel>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                  setOpen(false);
                } catch {
                  // The mutation has already shown the reason.
                } finally {
                  setBusy(false);
                }
              }}
            >
              {action}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function Menu({ trigger, items }: { trigger: ReactNode; items: ({ label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; checked?: boolean } | false | null)[] }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-48 animate-in rounded-xl border bg-surface p-1 shadow-lg">
          {items.filter((i) => !!i).map((i) => (
            <DropdownMenu.Item
              key={i.label}
              onSelect={i.onSelect}
              className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-sunken [&_svg]:size-4', i.danger ? 'text-bad' : 'text-ink')}
            >
              {i.icon}
              <span className="flex-1">{i.label}</span>
              {i.checked && <Check />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
