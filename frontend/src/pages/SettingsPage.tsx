import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronRight,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  Tag,
  Upload,
  Wallet as WalletIcon,
  ZapOff,
} from 'lucide-react';
import type { Wallet } from '@myfin/shared';
import { getPeriodInTz, SUPPORTED_TIMEZONES } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { Button, ConfirmDialog, ModalSheet, PageHeader } from '../components/ui';

export function SettingsPage() {
  const {
    user,
    version,
    theme,
    motion,
    hideBalance,
    toggleMotion,
    toggleHideBalance,
    updateSettings,
    logout,
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const tz = user?.timezone || 'Asia/Jakarta';
  const [wallets, setWallets] = useState<Wallet[]>([]);

  const [exportStart, setExportStart] = useState('');
  const [exportEnd, setExportEnd] = useState('');
  const [reportPeriod, setReportPeriod] = useState(() => getPeriodInTz(new Date(), tz));

  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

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
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan', 'error');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 10) {
      showToast('Kata sandi baru minimal 10 karakter.', 'error');
      return;
    }
    setChangingPw(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      showToast('Kata sandi diperbarui. Sesi lain dikeluarkan.');
      setPwOpen(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal mengganti kata sandi', 'error');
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
      showToast('Database dipulihkan. Silakan masuk kembali.', 'info');
      setRestoreFile(null);
      await logout();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Pemulihan gagal', 'error');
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
    <div className="page-enter pb-6">
      <PageHeader
        title="Pengaturan"
        subtitle={`Masuk sebagai ${user?.username || 'pengguna'}`}
      />

      <div className="mf-settings-grid">
        {/* Tampilan & Aksesibilitas */}
        <section className="mf-panel flex flex-col gap-4">
          <div className="mf-panel-head !mb-0">
            <div>
              <h2>Tampilan & preferensi</h2>
              <small>Tema, animasi, privasi, dan zona waktu</small>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Tema aplikasi</div>
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                Mode gelap bawaan untuk kenyamanan OLED
              </div>
            </div>
            <div className="mf-seg shrink-0">
              <button
                type="button"
                onClick={() => void handleSettingChange({ theme: 'dark' }, 'Tema gelap aktif')}
                className={`!px-3 ${theme === 'dark' ? 'active' : ''}`}
              >
                <span className="inline-flex items-center gap-1">
                  <Moon className="w-3.5 h-3.5 shrink-0" /> Gelap
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleSettingChange({ theme: 'light' }, 'Tema terang aktif')}
                className={`!px-3 ${theme === 'light' ? 'active' : ''}`}
              >
                <span className="inline-flex items-center gap-1">
                  <Sun className="w-3.5 h-3.5 shrink-0" /> Terang
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
            <div>
              <div className="text-sm font-semibold">Kurangi animasi</div>
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                Matikan transisi angka dan gerak halus
              </div>
            </div>
            <Button
              size="sm"
              variant={motion === 'reduce' ? 'primary' : 'secondary'}
              onClick={() => {
                toggleMotion();
                showToast(motion === 'reduce' ? 'Animasi normal aktif' : 'Animasi dikurangi');
              }}
            >
              <ZapOff className="w-3.5 h-3.5" /> {motion === 'reduce' ? 'Aktif' : 'Normal'}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
            <div>
              <div className="text-sm font-semibold">Sembunyikan saldo</div>
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                Masking nominal saldo di Beranda & Dompet
              </div>
            </div>
            <Button
              size="sm"
              variant={hideBalance ? 'primary' : 'secondary'}
              onClick={() => {
                toggleHideBalance();
                showToast(hideBalance ? 'Saldo ditampilkan' : 'Saldo disembunyikan');
              }}
            >
              {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {hideBalance ? 'Tersembunyi' : 'Terlihat'}
            </Button>
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
            <label htmlFor="set-wallet" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Dompet default
            </label>
            <select
              id="set-wallet"
              value={user?.defaultWalletId || ''}
              onChange={(e) =>
                void handleSettingChange(
                  { defaultWalletId: e.target.value || null },
                  'Dompet default diperbarui'
                )
              }
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              <option value="">Otomatis (dompet pertama)</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-tz" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Zona waktu
            </label>
            <select
              id="set-tz"
              value={user?.timezone || 'Asia/Jakarta'}
              onChange={(e) =>
                void handleSettingChange({ timezone: e.target.value }, 'Zona waktu diperbarui')
              }
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              {SUPPORTED_TIMEZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-sm pt-1">
            <span style={{ color: 'var(--muted)' }}>Mata uang utama</span>
            <span className="font-semibold">IDR (Rupiah Indonesia)</span>
          </div>
        </section>

        {/* Kelola Struktur & Keamanan */}
        <div className="flex flex-col gap-4">
          <section className="mf-panel">
            <div className="mf-panel-head !mb-1">
              <h2>Kelola data keuangan</h2>
            </div>
            <div>
              <button
                type="button"
                onClick={() => navigate('/wallets')}
                className="mf-row"
              >
                <div className="mf-row-icon">
                  <WalletIcon className="w-4 h-4" />
                </div>
                <div className="mf-row-body">
                  <div className="mf-row-title">Manajemen dompet</div>
                  <div className="mf-row-sub">Bank, e-wallet, tunai, dan rekonsiliasi saldo</div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--soft)' }} />
              </button>

              <button
                type="button"
                onClick={() => navigate('/categories')}
                className="mf-row"
              >
                <div className="mf-row-icon">
                  <Tag className="w-4 h-4" />
                </div>
                <div className="mf-row-body">
                  <div className="mf-row-title">Kategori</div>
                  <div className="mf-row-sub">Ubah ikon, warna, atau arsipkan kategori</div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--soft)' }} />
              </button>

              <button
                type="button"
                onClick={() => navigate('/merchant-rules')}
                className="mf-row"
              >
                <div className="mf-row-icon">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="mf-row-body">
                  <div className="mf-row-title">Aturan kategorisasi merchant</div>
                  <div className="mf-row-sub">Aturan deterministik untuk OCR & input manual</div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--soft)' }} />
              </button>
            </div>
          </section>

          <section className="mf-panel flex flex-col gap-2.5">
            <div className="mf-panel-head !mb-1">
              <h2>Akun & keamanan</h2>
            </div>
            <Button variant="secondary" className="w-full justify-between" onClick={() => setPwOpen(true)}>
              <span className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" /> Ganti kata sandi
              </span>
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button variant="danger" className="w-full" onClick={() => void logout()}>
              <LogOut className="w-4 h-4" /> Keluar
            </Button>
          </section>
        </div>

        {/* Ekspor CSV & Laporan Bulanan */}
        <section className="mf-panel flex flex-col gap-3.5">
          <div className="mf-panel-head !mb-0">
            <div>
              <h2>Ekspor data (CSV)</h2>
              <small>Aman dari formula injection spreadsheet</small>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="ex-start" className="text-xs" style={{ color: 'var(--muted)' }}>
                Dari (opsional)
              </label>
              <input
                id="ex-start"
                type="date"
                value={exportStart}
                onChange={(e) => setExportStart(e.target.value)}
                className="min-h-[42px] px-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ex-end" className="text-xs" style={{ color: 'var(--muted)' }}>
                Sampai (opsional)
              </label>
              <input
                id="ex-end"
                type="date"
                value={exportEnd}
                onChange={(e) => setExportEnd(e.target.value)}
                className="min-h-[42px] px-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>
          </div>

          <Button variant="secondary" onClick={() => triggerDownload(txCsvUrl)}>
            <FileSpreadsheet className="w-4 h-4" /> Export transaksi CSV
          </Button>

          <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
            <input
              type="month"
              aria-label="Periode laporan bulanan"
              value={reportPeriod}
              onChange={(e) => setReportPeriod(e.target.value)}
              className="min-h-[44px] px-3 rounded-xl border text-sm flex-1"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
            <Button
              variant="secondary"
              onClick={() =>
                triggerDownload(`/api/export/monthly-report?period=${encodeURIComponent(reportPeriod)}`)
              }
            >
              <Download className="w-4 h-4" /> Laporan
            </Button>
          </div>
        </section>

        {/* Backup & Restore */}
        <section className="mf-panel flex flex-col gap-3.5">
          <div className="mf-panel-head !mb-0">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h2>Backup & pemulihan</h2>
            </div>
          </div>

          <div
            className="rounded-xl border p-3 text-xs flex items-start gap-2"
            style={{
              backgroundColor: 'var(--color-warning-bg)',
              borderColor: 'var(--color-warning-border)',
              color: 'var(--warning)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              File backup berisi seluruh riwayat transaksi, target tabungan, dan jadwal tagihan pribadi. Simpan di tempat terenkripsi.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Button variant="secondary" onClick={() => triggerDownload('/api/backup')}>
              <Download className="w-4 h-4" /> Unduh backup
            </Button>
            <Button variant="secondary" onClick={() => restoreInputRef.current?.click()}>
              <Upload className="w-4 h-4" /> Pulihkan backup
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
        </section>
      </div>

      <div className="text-center text-xs mt-6" style={{ color: 'var(--soft)' }}>
        MYFIN 2.1 · Insight &amp; Planning (v{version}) · Private Personal Finance PWA
      </div>

      {/* Change Password Sheet */}
      <ModalSheet open={pwOpen} onClose={() => setPwOpen(false)} title="Ganti kata sandi">
        <form onSubmit={handleChangePassword} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="pw-cur" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Kata sandi saat ini
            </label>
            <input
              id="pw-cur"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="pw-new" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Kata sandi baru (minimal 10 karakter)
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
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <Button type="submit" size="lg" disabled={changingPw}>
            {changingPw ? 'Memperbarui...' : 'Simpan kata sandi'}
          </Button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(restoreFile)}
        onClose={() => setRestoreFile(null)}
        onConfirm={() => void handleConfirmRestore()}
        title="Pulihkan database dari backup?"
        message={`Ini akan mengganti seluruh data saat ini dengan "${restoreFile?.name}". Snapshot keamanan dibuat terlebih dahulu dan semua sesi aktif akan keluar setelah pemulihan.`}
        confirmLabel="Pulihkan database"
        destructive
        loading={restoring}
      />
    </div>
  );
}
