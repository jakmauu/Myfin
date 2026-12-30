import React, { useEffect, useId, useRef } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Moon,
  PieChart,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatNumberGrouped, formatPeriodLabel } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';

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
    <section
      className={`mf-panel ${className}`}
      style={{
        backgroundColor: elevated ? 'var(--surface2)' : 'var(--surface)',
        ...style,
      }}
    >
      {children}
    </section>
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
  const variantCls =
    variant === 'primary'
      ? 'primary'
      : variant === 'danger'
        ? 'danger'
        : variant === 'ghost'
          ? '!bg-transparent !border-transparent'
          : '';
  const sizeCls =
    size === 'sm'
      ? '!min-h-[38px] !px-3.5 text-xs'
      : size === 'lg'
        ? '!min-h-[50px] !px-5 text-sm'
        : '';

  return (
    <button
      type={type}
      className={`mf-btn ${variantCls} ${sizeCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Meter({
  value,
  limit,
  color,
  label = 'Progress',
}: {
  value: number;
  limit: number;
  color?: string;
  label?: string;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((value / limit) * 100)) : 0;
  const statusCls =
    !color && limit > 0 ? (value >= limit ? 'over' : value / limit >= 0.8 ? 'near' : '') : '';

  return (
    <div
      className="mf-meter"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div
        className={statusCls}
        style={{
          width: `${pct}%`,
          ...(color ? { backgroundColor: color } : {}),
        }}
      />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}) {
  const { theme, toggleTheme } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="mf-top">
      <div className="mf-top-left">
        <div className="mf-mobile-logo">
          <img
            src="/logo.png"
            alt=""
            aria-hidden="true"
            className="w-5 h-5 rounded-[6px] object-cover border"
            style={{ borderColor: 'var(--edge)' }}
          />
          <span>MYFIN</span>
        </div>
        {subtitle && <div className="mf-eyebrow">{subtitle}</div>}
        <h1>{title}</h1>
      </div>

      <div className="mf-top-actions">
        {rightSlot}
        <button
          type="button"
          onClick={() => void toggleTheme()}
          aria-label="Ubah tema"
          title="Ubah tema"
          className="mf-icon-btn mf-desktop-only"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
        <button
          type="button"
          onClick={() => navigate('/settings')}
          aria-label="Pengaturan"
          title="Pengaturan"
          className="mf-icon-btn"
        >
          <Settings className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => navigate('/transactions/new')}
          className="mf-btn primary mf-desktop-only"
        >
          <Plus className="w-4 h-4" /> Catat transaksi
        </button>
      </div>
    </header>
  );
}

export function InsightSubTabs() {
  const tabs = [
    { to: '/analytics', label: 'Ringkasan', icon: BarChart3, end: true },
    { to: '/analytics/calendar', label: 'Kalender', icon: Calendar, end: false },
    { to: '/analytics/pace', label: 'Pace', icon: TrendingUp, end: false },
    { to: '/analytics/flow', label: 'Arus kas', icon: GitBranch, end: false },
    { to: '/analytics/recap', label: 'Recap', icon: Sparkles, end: false },
  ];

  return (
    <nav className="mf-subtabs" aria-label="Halaman analitik">
      {tabs.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) => (isActive ? 'active' : '')}
        >
          <Icon className="w-4 h-4" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function PlanningSubTabs() {
  const tabs = [
    { to: '/budgets', label: 'Budget', icon: PieChart, end: true },
    { to: '/budgets/goals', label: 'Goals', icon: Target, end: false },
    { to: '/budgets/bills', label: 'Tagihan', icon: Bell, end: false },
  ];

  return (
    <nav className="mf-subtabs" aria-label="Halaman perencanaan">
      {tabs.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) => (isActive ? 'active' : '')}
        >
          <Icon className="w-4 h-4" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function MonthControls({
  period,
  maxPeriod,
  onPrev,
  onNext,
}: {
  period: string;
  maxPeriod?: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  const disableNext = Boolean(maxPeriod && period >= maxPeriod);
  return (
    <div className="flex items-center justify-between gap-2.5 mb-4">
      <button
        type="button"
        onClick={onPrev}
        aria-label="Bulan sebelumnya"
        className="mf-icon-btn"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <h2 className="text-[17px] font-bold tracking-tight text-center">
        {formatPeriodLabel(period)}
      </h2>
      <button
        type="button"
        onClick={onNext}
        disabled={disableNext}
        aria-label="Bulan berikutnya"
        className="mf-icon-btn"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );
}

export function QuickLink({
  to,
  title,
  desc,
  icon,
}: {
  to: string;
  title: string;
  desc: string;
  icon: React.ReactNode;
}) {
  return (
    <Link to={to} className="mf-quick-link">
      <div className="min-w-0">
        <div className="quick-name truncate">{title}</div>
        <small>{desc}</small>
      </div>
      <div className="mf-row-icon">{icon}</div>
    </Link>
  );
}

/**
 * Native <dialog>-backed bottom sheet / modal with accessible focus handling,
 * scroll containment, Esc support, Safari click-outside light-dismiss fallback,
 * AND swipe-down-from-handle gesture on mobile (<= 480px) matching MYFIN 2.1.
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
  const dragRef = useRef<{ startY: number; pointerId: number } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.style.removeProperty('transform');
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

  function onHandlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!sheet || window.innerWidth > 480) return;
    dragRef.current = { startY: e.clientY, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHandlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dy = Math.max(0, e.clientY - dragRef.current.startY);
    if (dialogRef.current) {
      dialogRef.current.style.transform = `translateY(${Math.min(220, dy)}px)`;
    }
  }

  function onHandlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dy = e.clientY - dragRef.current.startY;
    dragRef.current = null;
    if (dialogRef.current) {
      dialogRef.current.style.removeProperty('transform');
      if (e.type === 'pointerup' && dy > 90) {
        dialogRef.current.close();
      }
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`myfin-dialog ${sheet ? 'myfin-sheet' : ''}`}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="p-5 flex flex-col gap-3.5" style={{ overscrollBehavior: 'contain' }}>
        {sheet && (
          <div
            className="mf-handle"
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerEnd}
            onPointerCancel={onHandlePointerEnd}
          />
        )}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 id={titleId} className="text-xl font-bold leading-tight tracking-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Tutup dialog"
            className="mf-icon-btn !w-10 !min-h-[40px]"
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
  confirmLabel = 'Konfirmasi',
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
      <p className="text-sm leading-relaxed mb-2" style={{ color: 'var(--muted)' }}>
        {message}
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        <Button variant="secondary" onClick={onClose} autoFocus disabled={loading}>
          Batal
        </Button>
        <Button
          variant={destructive ? 'danger' : 'primary'}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? 'Memproses...' : confirmLabel}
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
    <div className="py-7 px-3 text-center flex flex-col items-center gap-2.5">
      <div className="mf-row-icon !w-11 !h-11">{icon}</div>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs mt-1 max-w-xs mx-auto" style={{ color: 'var(--muted)' }}>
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
}: {
  percent: number;
  status?: 'normal' | 'approaching' | 'reached' | 'over';
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const barCls = status === 'over' || status === 'reached' ? 'over' : status === 'approaching' ? 'near' : '';
  return (
    <div
      className="mf-meter"
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={barCls} style={{ width: `${clamped}%` }} />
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
      className={`flex items-center gap-2.5 rounded-[18px] border px-4 transition-colors focus-within:border-[var(--accent)] ${
        large ? 'py-3' : 'py-2.5'
      }`}
      style={{
        backgroundColor: 'var(--well)',
        borderColor: 'var(--line)',
      }}
    >
      <span
        className={`font-semibold select-none ${large ? 'text-xl' : 'text-base'}`}
        style={{ color: 'var(--muted)' }}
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
          large ? 'text-3xl tracking-tight min-h-[44px]' : 'text-xl min-h-[36px]'
        }`}
        style={{ color: 'var(--text)' }}
      />
    </div>
  );
}
