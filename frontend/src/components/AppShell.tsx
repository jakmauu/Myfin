import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Clock,
  Home,
  PieChart,
  Plus,
  ScanLine,
  Settings,
  Wallet as WalletIcon,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/transactions', label: 'History', icon: Clock, end: false },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, end: false },
  { to: '/budgets', label: 'Budget', icon: PieChart, end: false },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isOnline } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const hideBottomNav =
    location.pathname.startsWith('/transactions/new') ||
    location.pathname.startsWith('/transactions/edit') ||
    location.pathname.startsWith('/scan');

  return (
    <div className="min-h-dvh flex flex-col md:flex-row" style={{ backgroundColor: 'var(--bg-main)' }}>
      {/* Desktop Left Sidebar */}
      <aside
        className="hidden md:flex md:flex-col md:w-64 lg:w-72 shrink-0 border-r sticky top-0 h-dvh p-5 justify-between"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-2">
            <div>
              <div className="text-xl font-bold tracking-tight">MYFIN</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Personal Finance
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              aria-label="Settings"
              className="w-10 h-10 rounded-xl flex items-center justify-center border"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigate('/transactions/new')}
              className="min-h-[44px] rounded-xl px-3 text-sm font-semibold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              <Plus className="w-4 h-4" /> Add
            </button>
            <button
              type="button"
              onClick={() => navigate('/scan')}
              className="min-h-[44px] rounded-xl px-3 text-sm font-semibold flex items-center justify-center gap-1.5 border"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)',
              }}
            >
              <ScanLine className="w-4 h-4" /> Scan
            </button>
          </div>

          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors"
                style={({ isActive }) => ({
                  backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                  color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
                })}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </NavLink>
            ))}

            <div className="my-2 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

            <NavLink
              to="/wallets"
              className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors"
              style={({ isActive }) => ({
                backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
              })}
            >
              <WalletIcon className="w-5 h-5" />
              <span>Wallets</span>
            </NavLink>

            <NavLink
              to="/settings"
              className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors"
              style={({ isActive }) => ({
                backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
              })}
            >
              <Settings className="w-5 h-5" />
              <span>Settings</span>
            </NavLink>
          </nav>
        </div>

        <div className="px-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          Local-first · Private SQLite
        </div>
      </aside>

      {/* Main Content Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {!isOnline && (
          <div
            role="alert"
            className="px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 border-b safe-top"
            style={{
              backgroundColor: 'var(--color-warning-bg)',
              borderColor: 'var(--color-warning-border)',
              color: 'var(--color-warning)',
            }}
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline mode — reconnect to sync financial records.</span>
          </div>
        )}

        <main
          className="flex-1 w-full max-w-2xl mx-auto px-4 pt-3 md:px-8 md:py-6 safe-top"
          style={{
            paddingBottom: hideBottomNav
              ? 'calc(1.5rem + env(safe-area-inset-bottom, 0px))'
              : 'calc(5.5rem + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      {!hideBottomNav && (
        <nav
          aria-label="Bottom navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-md safe-bottom"
          style={{
            backgroundColor: 'var(--nav-bg)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="max-w-lg mx-auto grid grid-cols-4 h-16">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className="flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors"
                style={({ isActive }) => ({
                  color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)',
                })}
              >
                {({ isActive }) => (
                  <>
                    <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.8} />
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
