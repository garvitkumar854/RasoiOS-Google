import React from 'react';
import { AlertCircle, CheckCircle2, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../lib/theme';

export function ThemeToggleButton({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
      className={`inline-flex items-center justify-center h-9 w-9 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917] text-[#1A1816] dark:text-[#F5F2ED] hover:bg-[#F3F0EB] dark:hover:bg-[#24211E] transition-colors shrink-0 ${className}`}
    >
      {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
    </button>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  type = 'button',
  onClick,
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] dark:focus-visible:ring-[#EA580C] disabled:opacity-50 disabled:pointer-events-none cursor-pointer';
  const sizes = {
    sm: 'h-9 px-3.5 text-xs',
    md: 'h-10 px-4 text-sm',
    lg: 'h-11 px-5 text-sm',
  };
  const variants = {
    primary: 'bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#EA580C] dark:hover:bg-[#F97316] text-white',
    secondary:
      'bg-white dark:bg-[#1B1917] border border-[#E5E0D8] dark:border-[#2E2A26] text-[#1A1816] dark:text-[#F5F2ED] hover:bg-[#F3F0EB] dark:hover:bg-[#24211E]',
    ghost: 'text-[#635D56] dark:text-[#A8A096] hover:text-[#1A1816] dark:hover:text-[#F5F2ED] hover:bg-[#F3F0EB] dark:hover:bg-[#24211E]',
    danger: 'bg-[#B91C1C] hover:bg-[#991B1B] dark:bg-[#DC2626] dark:hover:bg-[#B91C1C] text-white',
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Input({
  label,
  error,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-xs font-medium text-[#1A1816] dark:text-[#F5F2ED]">
          {label}
        </span>
      )}
      <input
        {...props}
        className={`w-full h-10 px-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#121110] text-sm text-[#1A1816] dark:text-[#F5F2ED] placeholder:text-[#635D56]/60 dark:placeholder:text-[#A8A096]/60 focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C] dark:focus:border-[#EA580C] ${className}`}
      />
      {error && <span className="block text-xs text-[#B91C1C] dark:text-[#EF4444]">{error}</span>}
    </label>
  );
}

export function Select({
  label,
  children,
  className = '',
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-xs font-medium text-[#1A1816] dark:text-[#F5F2ED]">
          {label}
        </span>
      )}
      <select
        {...props}
        className={`w-full h-10 px-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#121110] text-sm text-[#1A1816] dark:text-[#F5F2ED] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C] ${className}`}
      >
        {children}
      </select>
    </label>
  );
}

export function Panel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917] ${className}`}
    >
      {children}
    </div>
  );
}

export function StatusLabel({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
  children: React.ReactNode;
}) {
  const tones = {
    neutral: 'text-[#635D56] dark:text-[#A8A096]',
    success: 'text-[#15803D] dark:text-[#22C55E]',
    warning: 'text-[#B45309] dark:text-[#F59E0B]',
    danger: 'text-[#B91C1C] dark:text-[#EF4444]',
    accent: 'text-[#C2410C] dark:text-[#EA580C]',
  };
  return <span className={`text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${maxWidth} rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1B1917] shadow-xl max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
          <h3 className="text-base font-semibold text-[#1A1816] dark:text-[#F5F2ED]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#635D56] hover:bg-[#F3F0EB] dark:hover:bg-[#24211E]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-[#635D56] dark:text-[#A8A096] leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center rounded-xl border border-dashed border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF9F7] dark:bg-[#121110]">
      <h4 className="text-sm font-semibold text-[#1A1816] dark:text-[#F5F2ED]">{title}</h4>
      <p className="mt-1 text-sm text-[#635D56] dark:text-[#A8A096] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function AlertBanner({
  tone = 'error',
  message,
  onDismiss,
}: {
  tone?: 'error' | 'success' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    error: 'border-[#B91C1C]/30 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[#991B1B] dark:text-[#FCA5A5]',
    success: 'border-[#15803D]/30 bg-[#F0FDF4] dark:bg-[#052E16]/40 text-[#166534] dark:text-[#86EFAC]',
    info: 'border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F3F0EB] dark:bg-[#24211E] text-[#1A1816] dark:text-[#F5F2ED]',
  };
  return (
    <div className={`flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-sm ${styles[tone]}`}>
      <div className="flex items-start gap-2.5">
        {tone === 'error' ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> : <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="opacity-70 hover:opacity-100">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-11 rounded-lg bg-[#F3F0EB] dark:bg-[#24211E] animate-pulse"
        />
      ))}
    </div>
  );
}
