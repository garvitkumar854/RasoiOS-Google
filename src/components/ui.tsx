import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, Loader2, Minus, Plus, X, XCircle } from 'lucide-react';
import { AlertDialog, Dialog as RDialog, DropdownMenu, Popover as RPopover, Switch as RSwitch } from 'radix-ui';
import { ButtonHTMLAttributes, ComponentProps, CSSProperties, InputHTMLAttributes, ReactNode, useId, useState } from 'react';
import type { FoodType } from '../../shared/types';
import { cn } from '../lib/format';
import { mediaUrl } from '../lib/media';

// ----------------------------------------------------------------- buttons

const buttonVariants = {
  primary:
    'bg-brand bg-linear-to-b from-white/14 to-transparent text-on-brand shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_1px_2px_rgb(0_0_0/0.12),0_6px_14px_-6px_color-mix(in_oklab,var(--brand)_70%,transparent)] hover:bg-brand-strong',
  secondary: 'border bg-surface text-ink shadow-xs hover:border-line-strong hover:bg-sunken/60',
  soft: 'bg-brand-tint text-brand hover:bg-brand/15',
  ghost: 'text-soft hover:bg-sunken hover:text-ink',
  danger: 'border border-bad/25 bg-bad-tint text-bad hover:border-bad/60',
  destructive: 'bg-bad text-white shadow-xs hover:bg-bad/90 dark:text-[#1f0707]',
};
const buttonSizes = { sm: 'h-9 px-3 text-sm', md: 'h-10 px-4 text-sm', lg: 'h-12 px-6 text-[15px]', icon: 'size-10' };

export type ButtonVariant = keyof typeof buttonVariants;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
}

export const buttonClass = (variant: ButtonVariant = 'primary', size: keyof typeof buttonSizes = 'md', className = '') =>
  cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
    buttonVariants[variant],
    buttonSizes[size],
    className
  );

export function Button({ variant, size, loading, className, children, disabled, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)} {...props}>
      {loading && <Loader2 className="animate-spin" />}
      {children}
    </button>
  );
}

/** A button that only shows an icon always needs a name for screen readers. */
export const IconButton = ({ label, variant = 'ghost', ...props }: ButtonProps & { label: string }) => <Button variant={variant} size="icon" aria-label={label} title={label} {...props} />;

export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded-md border bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-soft shadow-xs">{children}</kbd>
);

// ------------------------------------------------------------------- forms

const control =
  'w-full rounded-[10px] border bg-surface px-3 text-sm text-ink shadow-xs transition-[border-color,box-shadow] placeholder:text-soft/70 hover:border-line-strong focus:border-brand focus:ring-[3px] focus:ring-brand/15 focus:outline-none disabled:opacity-60';

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-[13px] font-medium">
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
  <RSwitch.Root
    onCheckedChange={onChange}
    className="h-6 w-[42px] shrink-0 rounded-full bg-line-strong p-0.5 shadow-[inset_0_1px_2px_rgb(0_0_0/0.1)] transition-colors duration-200 data-[state=checked]:bg-good disabled:opacity-50 dark:data-[state=checked]:bg-good/75"
    {...props}
  >
    <RSwitch.Thumb className="block size-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-(--ease-spring) data-[state=checked]:translate-x-[18px]" />
  </RSwitch.Root>
);

export function Stepper({ value, onChange, min = 0, label }: { value: number; onChange: (n: number) => void; min?: number; label: string }) {
  const btn = 'grid size-9 place-items-center rounded-[9px] transition-colors hover:bg-sunken active:scale-95 disabled:opacity-40';
  return (
    <div className="inline-flex items-center rounded-[10px] border bg-surface shadow-xs" role="group" aria-label={label}>
      <button type="button" className={btn} aria-label="Less" disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus className="size-4" />
      </button>
      <span key={value} className="min-w-6 animate-pop text-center text-sm font-semibold tabular-nums" aria-live="polite">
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
    <div role="group" aria-label={label} className={cn('no-scrollbar flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-[11px] border bg-sunken/70 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className="h-8 rounded-[9px] px-3 text-sm font-medium whitespace-nowrap text-soft transition-all duration-200 hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ layout

export const Card = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('rounded-2xl border bg-surface shadow-xs', className)} {...props} />;

export function Section({ title, hint, icon, action, children, className }: { title: string; hint?: ReactNode; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-4 sm:p-5', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {icon && <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand [&_svg]:size-[18px]">{icon}</span>}
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {hint && <p className="text-sm text-soft">{hint}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export const PageHeader = ({ title, hint, eyebrow, children }: { title: string; hint?: ReactNode; eyebrow?: ReactNode; children?: ReactNode }) => (
  <div className="mb-6 flex animate-up flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      {eyebrow && <p className="mb-1 text-xs font-semibold tracking-wide text-brand uppercase">{eyebrow}</p>}
      <h1 className="text-2xl font-bold sm:text-[28px] sm:leading-9">{title}</h1>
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

export const Badge = ({ tone = 'neutral', dot, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3', tones[tone], className)}>
    {dot && <span className="size-1.5 rounded-full bg-current" />}
    {children}
  </span>
);

const noticeIcon: Record<Tone, ReactNode> = { neutral: <Info />, brand: <Info />, good: <CheckCircle2 />, warn: <AlertTriangle />, bad: <XCircle /> };

export const Notice = ({ tone = 'warn', children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) => (
  <div role="status" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-current/10 px-4 py-3 text-sm', tones[tone])}>
    <span className="shrink-0 [&_svg]:size-[18px]">{noticeIcon[tone]}</span>
    <div className="min-w-0 flex-1">{children}</div>
    {action}
  </div>
);

export function Avatar({ name, path, className }: { name: string; path?: string | null; className?: string }) {
  const url = mediaUrl(path);
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className={cn('grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-linear-to-br from-brand-tint to-brand/20 text-xs font-semibold text-brand ring-1 ring-black/5 dark:ring-white/10', className)} aria-hidden>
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

/** A used-of-allowed bar, for plan limits. */
export function Meter({ label, used, max }: { label: string; used: number; max: number | null }) {
  const share = max ? Math.min(1, used / max) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-soft">{label}</span>
        <span className="font-medium tabular-nums">
          {used}
          <span className="text-soft"> / {max ?? '∞'}</span>
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken" role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={max ?? undefined}>
        <div className={cn('h-full rounded-full transition-[width] duration-700 ease-(--ease-fluid)', share >= 0.9 ? 'bg-bad' : share >= 0.7 ? 'bg-warn' : 'bg-brand')} style={{ width: `${max ? Math.max(2, share * 100) : 4}%` }} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ states

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('shimmer rounded-xl', className)} />;

export const SkeletonRows = ({ rows = 5 }: { rows?: number }) => (
  <div className="space-y-2" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <Skeleton key={i} className="h-16" />
    ))}
  </div>
);

export const Empty = ({ icon, art, title, children, action, className }: { icon?: ReactNode; art?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; className?: string }) => (
  <div className={cn('flex animate-up flex-col items-center rounded-2xl border border-dashed bg-surface/50 px-6 py-12 text-center', className)}>
    {art ?? (icon && <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-linear-to-b from-brand-tint to-transparent text-brand ring-1 ring-brand/10 [&_svg]:size-6">{icon}</div>)}
    <p className="font-display text-base font-semibold">{title}</p>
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
    <span className="size-8 animate-spin rounded-full border-[3px] border-brand/15 border-t-brand" />
  </div>
);

/** For lists that arrive one row after another: <li style={seq(i)} className="stagger">. */
export const seq = (i: number) => ({ '--i': i }) as CSSProperties;

// ---------------------------------------------------------------- overlays

const overlay = 'fixed inset-0 bg-black/40 backdrop-blur-[3px] data-[state=closed]:animate-out data-[state=open]:animate-in';

/** Centred on large screens, a bottom sheet on phones. */
export function Dialog({ open, onClose, title, hint, icon, children, footer, wide }: { open: boolean; onClose: () => void; title: string; hint?: string; icon?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <RDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RDialog.Portal>
        <RDialog.Overlay className={cn(overlay, 'z-40')} />
        <RDialog.Content
          {...(!hint && { 'aria-describedby': undefined })}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border bg-surface shadow-lg outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet',
            'sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[88dvh] sm:w-[calc(100%-2rem)] sm:rounded-2xl sm:data-[state=closed]:animate-pop-out sm:data-[state=open]:animate-pop',
            wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'
          )}
        >
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" aria-hidden />
          <div className="flex items-start justify-between gap-4 px-5 pt-3 pb-4 sm:pt-5">
            <div className="flex min-w-0 items-start gap-3">
              {icon && <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand [&_svg]:size-5">{icon}</span>}
              <div className="min-w-0">
                <RDialog.Title className="font-display text-lg font-semibold">{title}</RDialog.Title>
                {hint && <RDialog.Description className="text-sm text-soft">{hint}</RDialog.Description>}
              </div>
            </div>
            <RDialog.Close className="-m-1.5 rounded-lg p-1.5 text-soft transition-colors hover:bg-sunken hover:text-ink" aria-label="Close">
              <X className="size-5" />
            </RDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t bg-sunken/40 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:rounded-b-2xl">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** Asks before anything that cannot be undone. */
export function Confirm({ trigger, title, children, action, onConfirm, tone = 'danger' }: { trigger: ReactNode; title: string; children: ReactNode; action: string; onConfirm: () => Promise<unknown> | void; tone?: 'danger' | 'default' }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={cn(overlay, 'z-[60]')} />
        <AlertDialog.Content className="fixed inset-0 z-[70] m-auto h-fit w-[calc(100%-2rem)] max-w-md rounded-2xl border bg-surface p-6 shadow-lg data-[state=closed]:animate-pop-out data-[state=open]:animate-pop">
          <span className={cn('mb-4 grid size-11 place-items-center rounded-full [&_svg]:size-5', tone === 'danger' ? 'bg-bad-tint text-bad' : 'bg-brand-tint text-brand')}>
            {tone === 'danger' ? <AlertTriangle /> : <Info />}
          </span>
          <AlertDialog.Title className="font-display text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-1.5 text-sm text-soft">{children}</div>
          </AlertDialog.Description>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel className={buttonClass('secondary')}>Go back</AlertDialog.Cancel>
            <Button
              variant={tone === 'danger' ? 'destructive' : 'primary'}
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

const floating = 'z-50 origin-(--radix-popper-transform-origin) rounded-xl border bg-surface shadow-lg data-[state=closed]:animate-pop-out data-[state=open]:animate-pop';

export function Menu({ trigger, items }: { trigger: ReactNode; items: ({ label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; checked?: boolean } | false | null)[] }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={cn(floating, 'min-w-52 p-1')}>
          {items.filter((i) => !!i).map((i) => (
            <DropdownMenu.Item
              key={i.label}
              onSelect={i.onSelect}
              className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-sunken [&_svg]:size-4 [&_svg]:text-soft', i.danger ? 'text-bad [&_svg]:text-bad' : 'text-ink')}
            >
              {i.icon}
              <span className="flex-1">{i.label}</span>
              {i.checked && <Check className="text-brand!" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** A small panel that opens under a button, such as the notification list. */
export function Popover({ trigger, children, className, open, onOpenChange }: { trigger: ReactNode; children: ReactNode; className?: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <RPopover.Root open={open} onOpenChange={onOpenChange}>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content align="end" sideOffset={8} collisionPadding={12} className={cn(floating, 'w-[min(24rem,calc(100vw-1.5rem))] outline-none', className)}>
          {children}
        </RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}
