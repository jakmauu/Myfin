import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Calendar,
  FileText,
  GitBranch,
  Home,
  LayoutGrid,
  PieChart,
  Plus,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Wallet as WalletIcon,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const FINANCE_NAV = [
  { to: '/', label: 'Overview', icon: Home, end: true },
  { to: '/transactions', label: 'Transaksi', icon: FileText, end: false },
  { to: '/analytics', label: 'Analitik', icon: BarChart3, end: true },
  { to: '/budgets', label: 'Budget', icon: PieChart, end: true },
];

const INSIGHT_PLAN_NAV = [
  { to: '/analytics/calendar', label: 'Spending calendar', icon: Calendar },
  { to: '/analytics/pace', label: 'Spending pace', icon: TrendingUp },
  { to: '/analytics/flow', label: 'Money flow', icon: GitBranch },
  { to: '/analytics/recap', label: 'Monthly recap', icon: Sparkles },
  { to: '/budgets/goals', label: 'Saving goals', icon: Target },
  { to: '/budgets/bills', label: 'Upcoming bills', icon: Bell },
];

const MANAGE_NAV = [
  { to: '/wallets', label: 'Dompet', icon: WalletIcon },
  { to: '/categories', label: 'Kategori', icon: LayoutGrid },
  { to: '/settings', label: 'Pengaturan', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isOnline } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const path = location.pathname;
  const isAnalyticsSection = path.startsWith('/analytics');
  const isBudgetSection = path.startsWith('/budgets');
  const hideBottomNav =
    path.startsWith('/transactions/new') ||
    path.startsWith('/transactions/edit') ||
    path.startsWith('/scan');

  const initial = (user?.username || 'M').slice(0, 1).toUpperCase();

  return (
    <div className="mf-app">
      {/* Desktop Sidebar matching MYFIN 2.1 Reference */}
      <aside className="mf-sidebar" aria-label="Navigasi desktop">
        <div className="mf-brand">
          <img
            src="/logo.png"
            alt="MYFIN logo"
            className="w-10 h-10 rounded-[12px] object-cover border shrink-0"
            style={{
              borderColor: 'var(--edge)',
              boxShadow: '0 3px 0 #0a120e',
            }}
          />
          <div>
            MYFIN<span>.</span>
          </div>
        </div>

        <div className="mf-side-group">
          <div className="mf-group-label">Keuangan</div>
          {FINANCE_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `mf-nav-btn ${isActive ? 'active' : ''}`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>

        <div className="mf-side-group">
          <div className="mf-group-label">Insight &amp; rencana</div>
          {INSIGHT_PLAN_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `mf-nav-btn ${isActive ? 'active' : ''}`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>

        <div className="mf-side-group">
          <div className="mf-group-label">Kelola</div>
          {MANAGE_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `mf-nav-btn ${isActive ? 'active' : ''}`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>

        <div className="mf-side-foot">
          <button
            type="button"
            onClick={() => navigate('/transactions/new')}
            className="mf-btn primary w-full"
          >
            <Plus className="w-4 h-4" /> Catat transaksi
          </button>

          <div className="mf-profile">
            <div className="mf-avatar">{initial}</div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{user?.username || 'Personal'}</div>
              <small className="text-[11px]" style={{ color: 'var(--muted)' }}>
                MYFIN 2.1
              </small>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex flex-col">
        {!isOnline && (
          <div
            role="alert"
            className="px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 border-b safe-top"
            style={{
              backgroundColor: 'var(--color-warning-bg)',
              borderColor: 'var(--color-warning-border)',
              color: 'var(--warning)',
            }}
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Mode offline — sambungkan internet untuk sinkronisasi data keuangan.</span>
          </div>
        )}

        <main className="mf-main">{children}</main>
      </div>

      {/* Floating Capsule Mobile Bottom Nav with Central Tactile + FAB */}
      {!hideBottomNav && (
        <nav className="mf-mobile-nav" aria-label="Navigasi utama">
          <NavLink
            to="/"
            end
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            <Home className="w-5 h-5" />
            <span>Beranda</span>
          </NavLink>

          <NavLink
            to="/transactions"
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            <FileText className="w-5 h-5" />
            <span>Riwayat</span>
          </NavLink>

          <button
            type="button"
            className="mf-fab"
            onClick={() => navigate('/transactions/new')}
            aria-label="Catat transaksi"
          >
            <Plus className="w-6 h-6" />
          </button>

          <NavLink
            to="/analytics"
            className={() => (isAnalyticsSection ? 'active' : '')}
          >
            <BarChart3 className="w-5 h-5" />
            <span>Analitik</span>
          </NavLink>

          <NavLink
            to="/budgets"
            className={() => (isBudgetSection ? 'active' : '')}
          >
            <PieChart className="w-5 h-5" />
            <span>Budget</span>
          </NavLink>
        </nav>
      )}
    </div>
  );
}
