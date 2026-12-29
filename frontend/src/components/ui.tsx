import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { formatNumberGrouped } from '@myfin/shared';

export function Card({
  children,
  className = '',
  elevated = false,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 ${className}`}
      style={{
        backgroundColor: elevated ? 'var(--bg-card)' : 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[38px] px-3.5 text-sm rounded-xl'
      : size === 'lg'
        ? 'min-h-[50px] px-5 text-base rounded-2xl'
        : 'min-h-[44px] px-4 text-sm rounded-xl';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: 'var(--accent-primary)',
          color: 'var(--accent-primary-text)',
          border: '1px solid transparent',
        }
      : variant === 'secondary'
        ? {
            backgroundColor: 'var(--bg-card)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-subtle)',
          }
        : variant === 'danger'
          ? {
              backgroundColor: 'var(--color-danger-bg)',
              color: 'var(--color-expense)',
              border: '1px solid var(--color-danger-border)',
            }
          : {
              backgroundColor: 'transparent',
              color: 'var(--text-secondary)',
              border: '1px solid transparent',
            };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-opacity active:opacity-80 disabled:opacity-45 disabled:cursor-not-allowed ${sizeClass} ${className}`}
      style={variantStyle}
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * Native <dialog>-backed bottom sheet / modal with accessible focus handling,
 * scroll containment, Esc support, and Safari click-outside light-dismiss fallback.
 */
export function ModalSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  sheet = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  sheet?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      if (open) onClose();
    };

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [open, onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`myfin-dialog ${sheet ? 'myfin-sheet' : ''}`}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="p-5">
        {sheet && (
          <div className="w-10 h-1 rounded-full mx-auto mb-4 opacity-40" style={{ backgroundColor: 'var(--text-secondary)' }} />
        )}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h1 id={titleId} className="text-lg font-semibold leading-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close dialog"
            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <ModalSheet open={open} onClose={onClose} title={title} sheet={false}>
      <p className="text-sm leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>
        {message}
      </p>
      <div className="flex items-center justify-end gap-2.5">
        <Button variant="secondary" onClick={onClose} autoFocus disabled={loading}>
          Cancel
        </Button>
        <Button
          variant={destructive ? 'danger' : 'primary'}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? 'Processing...' : confirmLabel}
        </Button>
      </div>
    </ModalSheet>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="rounded-2xl border p-6 text-center flex flex-col items-center gap-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div
        className="w-12 h-12 rounded-2xl flex items-center justify-center"
        style={{ backgroundColor: 'var(--bg-card)', color: 'var(--accent-primary)' }}
      >
        {icon}
      </div>
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm mt-1 max-w-xs mx-auto" style={{ color: 'var(--text-secondary)' }}>
          {description}
        </p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function SegmentedProgressBar({
  percent,
  status = 'normal',
  segments = 10,
}: {
  percent: number;
  status?: 'normal' | 'approaching' | 'reached' | 'over';
  segments?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const filledCount = Math.round((clamped / 100) * segments);
  const activeColor =
    status === 'over' || status === 'reached'
      ? 'var(--color-expense)'
      : status === 'approaching'
        ? 'var(--color-warning)'
        : 'var(--color-income)';

  return (
    <div
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: segments }).map((_, idx) => (
        <div
          key={idx}
          className="h-2.5 rounded-sm transition-colors"
          style={{
            backgroundColor: idx < filledCount ? activeColor : 'var(--bg-input)',
          }}
        />
      ))}
    </div>
  );
}

export function AmountInput({
  id,
  value,
  onChange,
  placeholder = '0',
  large = false,
  autoFocus = false,
}: {
  id: string;
  value: string;
  onChange: (digits: string) => void;
  placeholder?: string;
  large?: boolean;
  autoFocus?: boolean;
}) {
  const formatted = formatNumberGrouped(value);

  return (
    <div
      className={`flex items-center gap-2 rounded-2xl border px-4 transition-colors focus-within:border-[var(--accent-primary)] ${large ? 'py-3.5' : 'py-2.5'}`}
      style={{
        backgroundColor: 'var(--bg-input)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <span
        className={`font-semibold select-none ${large ? 'text-2xl' : 'text-base'}`}
        style={{ color: 'var(--text-secondary)' }}
      >
        Rp
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="next"
        autoFocus={autoFocus}
        value={formatted}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 12);
          onChange(digits);
        }}
        placeholder={placeholder}
        className={`w-full bg-transparent border-0 outline-none focus-visible:outline-none tabular-nums font-bold ${
          large ? 'text-3xl tracking-tight' : 'text-lg'
        }`}
        style={{ color: 'var(--text-main)' }}
      />
    </div>
  );
}
