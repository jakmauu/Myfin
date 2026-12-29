import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  Tag,
  Upload,
  Wallet as WalletIcon,
} from 'lucide-react';
import type { Wallet } from '@myfin/shared';
import { getPeriodInTz, SUPPORTED_TIMEZONES } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { Button, Card, ConfirmDialog, ModalSheet } from '../components/ui';

export function SettingsPage() {
  const { user, version, theme, updateSettings, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const tz = user?.timezone || 'Asia/Jakarta';
  const [wallets, setWallets] = useState<Wallet[]>([]);

  // Export date range
  const [exportStart, setExportStart] = useState('');
  const [exportEnd, setExportEnd] = useState('');
  const [reportPeriod, setReportPeriod] = useState(() => getPeriodInTz(new Date(), tz));

  // Password change modal
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  // Restore backup confirmation
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    api
      .listWallets(false)
      .then((res) => setWallets(res.wallets))
      .catch(() => {});
  }, []);

  async function handleSettingChange(patch: Parameters<typeof updateSettings>[0], toastMsg: string) {
    try {
      await updateSettings(patch);
      showToast(toastMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save setting', 'error');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 10) {
      showToast('New password must be at least 10 characters.', 'error');
      return;
    }
    setChangingPw(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      showToast('Password updated. Other sessions signed out.');
      setPwOpen(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to change password', 'error');
    } finally {
      setChangingPw(false);
    }
  }

  function triggerDownload(url: string) {
    window.location.assign(url);
  }

  async function handleConfirmRestore() {
    if (!restoreFile) return;
    setRestoring(true);
    try {
      await api.restoreDatabase(restoreFile);
      showToast('Database restored. Please sign in again.', 'info');
      setRestoreFile(null);
      await logout();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Restore failed', 'error');
    } finally {
      setRestoring(false);
    }
  }

  const txCsvUrl = `/api/export/transactions${
    exportStart || exportEnd
      ? `?${new URLSearchParams({
          ...(exportStart ? { startDate: exportStart } : {}),
          ...(exportEnd ? { endDate: exportEnd } : {}),
        }).toString()}`
      : ''
  }`;

  return (
    <div className="flex flex-col gap-4 pb-6">
      <header className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="w-10 h-10 rounded-xl border flex items-center justify-center"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Settings</h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Signed in as {user?.username}
          </p>
        </div>
      </header>

      {/* Appearance & Preferences */}
      <Card className="flex flex-col gap-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Preferences
        </h2>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Theme</div>
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Dark mode is default for OLED clarity
            </div>
          </div>
          <div
            className="flex p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => void handleSettingChange({ theme: 'dark' }, 'Dark theme enabled')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5"
              style={{
                backgroundColor: theme === 'dark' ? 'var(--bg-card)' : 'transparent',
                color: theme === 'dark' ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
            <button
              type="button"
              onClick={() => void handleSettingChange({ theme: 'light' }, 'Light theme enabled')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5"
              style={{
                backgroundColor: theme === 'light' ? 'var(--bg-card)' : 'transparent',
                color: theme === 'light' ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="set-wallet" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Default Wallet
          </label>
          <select
            id="set-wallet"
            value={user?.defaultWalletId || ''}
            onChange={(e) =>
              void handleSettingChange(
                { defaultWalletId: e.target.value || null },
                'Default wallet updated'
              )
            }
            className="min-h-[46px] px-3.5 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
          >
            <option value="">None (pick automatically)</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="set-tz" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Time Zone
          </label>
          <select
            id="set-tz"
            value={user?.timezone || 'Asia/Jakarta'}
            onChange={(e) =>
              void handleSettingChange({ timezone: e.target.value }, 'Time zone updated')
            }
            className="min-h-[46px] px-3.5 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
          >
            {SUPPORTED_TIMEZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-sm pt-1">
          <span style={{ color: 'var(--text-secondary)' }}>Default Currency</span>
          <span className="font-semibold">IDR (Indonesian Rupiah)</span>
        </div>
      </Card>

      {/* Finance Structure Management */}
      <Card className="py-1.5">
        <div className="divide-y divide-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => navigate('/wallets')}
            className="w-full py-3.5 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <WalletIcon className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <span className="text-sm font-medium">Wallet Management</span>
            </div>
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          </button>

          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="w-full py-3.5 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <Tag className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <span className="text-sm font-medium">Categories</span>
            </div>
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          </button>

          <button
            type="button"
            onClick={() => navigate('/merchant-rules')}
            className="w-full py-3.5 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <span className="text-sm font-medium">Merchant Categorization Rules</span>
            </div>
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          </button>
        </div>
      </Card>

      {/* Data Export */}
      <Card className="flex flex-col gap-3.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Data Export (CSV)
        </h2>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="ex-start" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              From (optional)
            </label>
            <input
              id="ex-start"
              type="date"
              value={exportStart}
              onChange={(e) => setExportStart(e.target.value)}
              className="min-h-[42px] px-2.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="ex-end" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              To (optional)
            </label>
            <input
              id="ex-end"
              type="date"
              value={exportEnd}
              onChange={(e) => setExportEnd(e.target.value)}
              className="min-h-[42px] px-2.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
        </div>

        <Button variant="secondary" onClick={() => triggerDownload(txCsvUrl)}>
          <FileSpreadsheet className="w-4 h-4" /> Export Transactions CSV
        </Button>

        <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <input
            type="month"
            aria-label="Monthly report period"
            value={reportPeriod}
            onChange={(e) => setReportPeriod(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border text-sm flex-1"
            style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
          />
          <Button
            variant="secondary"
            onClick={() =>
              triggerDownload(`/api/export/monthly-report?period=${encodeURIComponent(reportPeriod)}`)
            }
          >
            <Download className="w-4 h-4" /> Monthly Report
          </Button>
        </div>
      </Card>

      {/* SQLite Backup & Restore */}
      <Card className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Database Backup & Restore
          </h2>
        </div>

        <div
          className="rounded-xl border p-3 text-xs flex items-start gap-2"
          style={{
            backgroundColor: 'var(--color-warning-bg)',
            borderColor: 'var(--color-warning-border)',
            color: 'var(--color-warning)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Backup files contain your complete private financial history. Store them securely in encrypted storage.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Button variant="secondary" onClick={() => triggerDownload('/api/backup')}>
            <Download className="w-4 h-4" /> Download Full Backup
          </Button>

          <Button variant="secondary" onClick={() => restoreInputRef.current?.click()}>
            <Upload className="w-4 h-4" /> Restore from Backup
          </Button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setRestoreFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </Card>

      {/* Security & Account */}
      <Card className="flex flex-col gap-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
          Account & Security
        </h2>
        <Button variant="secondary" className="w-full justify-between" onClick={() => setPwOpen(true)}>
          <span className="flex items-center gap-2">
            <KeyRound className="w-4 h-4" /> Change Password
          </span>
          <ChevronRight className="w-4 h-4" />
        </Button>

        <Button variant="danger" className="w-full" onClick={() => void logout()}>
          <LogOut className="w-4 h-4" /> Sign Out
        </Button>
      </Card>

      <div className="text-center text-xs py-2" style={{ color: 'var(--text-muted)' }}>
        MYFIN v{version} · Private Personal Finance PWA
      </div>

      {/* Change Password Sheet */}
      <ModalSheet open={pwOpen} onClose={() => setPwOpen(false)} title="Change Password">
        <form onSubmit={handleChangePassword} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="pw-cur" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Current Password
            </label>
            <input
              id="pw-cur"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="pw-new" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              New Password (minimum 10 characters)
            </label>
            <input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <Button type="submit" size="lg" disabled={changingPw}>
            {changingPw ? 'Updating...' : 'Update Password'}
          </Button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(restoreFile)}
        onClose={() => setRestoreFile(null)}
        onConfirm={() => void handleConfirmRestore()}
        title="Restore Database from Backup?"
        message={`This will replace your current database with "${restoreFile?.name}". A safety backup of your current database is automatically saved first, and all active sessions will be signed out after restoration.`}
        confirmLabel="Restore Database"
        destructive
        loading={restoring}
      />
    </div>
  );
}
