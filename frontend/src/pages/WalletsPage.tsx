import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Plus, Wallet as WalletIcon } from 'lucide-react';
import type { Wallet, WalletType } from '@myfin/shared';
import { formatIDR } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { AmountInput, Button, EmptyState, ModalSheet, PageHeader } from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';

const WALLET_TYPE_DEFAULTS: Record<WalletType, { label: string; icon: string; color: string }> = {
  bank: { label: 'Bank', icon: 'landmark', color: '#58836A' },
  ewallet: { label: 'E-Wallet', icon: 'smartphone', color: '#7CC6A4' },
  cash: { label: 'Tunai', icon: 'banknote', color: '#A5E9B5' },
  savings: { label: 'Tabungan', icon: 'piggy-bank', color: '#B9EDC8' },
  other: { label: 'Lainnya', icon: 'wallet', color: '#8BB8A8' },
};

export function WalletsPage() {
  const navigate = useNavigate();
  const { hideBalance, dataVersion, notifyDataChanged } = useAuth();
  const { showToast } = useToast();

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<WalletType>('bank');
  const [openingBalance, setOpeningBalance] = useState('');
  const [openingDate, setOpeningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [color, setColor] = useState('#58836A');
  const [saving, setSaving] = useState(false);

  const loadWallets = useCallback(async () => {
    try {
      const res = await api.listWallets(true);
      setWallets(res.wallets);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat dompet', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadWallets();
  }, [loadWallets, dataVersion]);

  const activeWallets = wallets.filter((w) => !w.isArchived);
  const archivedWallets = wallets.filter((w) => w.isArchived);
  const totalBalance = wallets.reduce((sum, w) => sum + w.currentBalance, 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await api.createWallet({
        name: name.trim(),
        type,
        openingBalance: openingBalance ? Number.parseInt(openingBalance, 10) : 0,
        openingBalanceDate: openingDate,
        icon: WALLET_TYPE_DEFAULTS[type].icon,
        color,
      });
      showToast('Dompet ditambahkan.');
      setModalOpen(false);
      setName('');
      setOpeningBalance('');
      notifyDataChanged();
      void loadWallets();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal membuat dompet', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-enter">
      <PageHeader
        title="Dompet"
        subtitle={`${activeWallets.length} dompet aktif`}
      />

      <div className="mf-plan-hero flex-col sm:flex-row !items-start sm:!items-center">
        <div className="min-w-0 w-full sm:w-auto">
          <div className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
            Total saldo seluruh dompet
          </div>
          <div className="mf-big-stat">
            {loading ? (
              <span className="inline-block skeleton-block h-8 w-40 align-middle" />
            ) : (
              <RollingAmount value={totalBalance} masked={hideBalance} />
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          {activeWallets.length >= 2 && (
            <Button
              size="sm"
              variant="secondary"
              className="flex-1 sm:flex-none"
              onClick={() => navigate('/transactions/new', { state: { transactionType: 'transfer' } })}
            >
              <ArrowLeftRight className="w-4 h-4" /> Transfer
            </Button>
          )}
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" /> Tambah dompet
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="mf-wallet-grid">
          <div className="mf-panel"><div className="skeleton-block h-28 w-full" /></div>
          <div className="mf-panel"><div className="skeleton-block h-28 w-full" /></div>
        </div>
      ) : activeWallets.length === 0 ? (
        <div className="mf-panel">
          <EmptyState
            icon={<WalletIcon className="w-5 h-5" />}
            title="Belum ada dompet"
            description="Tambahkan Bank Mandiri, BCA, GoPay, DANA, atau Tunai untuk mulai mencatat."
            action={<Button onClick={() => setModalOpen(true)}>Tambah dompet</Button>}
          />
        </div>
      ) : (
        <div className="mf-wallet-grid">
          {activeWallets.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => navigate(`/wallets/${w.id}`)}
              className="mf-wallet-card"
            >
              <div className="flex items-center justify-between gap-3">
                <div
                  className="mf-row-icon"
                  style={{ color: w.color || 'var(--accent)' }}
                >
                  <DynamicIcon name={w.icon} className="w-5 h-5" />
                </div>
                <span
                  className="text-xs px-2.5 py-1 rounded-full border font-semibold"
                  style={{
                    backgroundColor: 'var(--well)',
                    borderColor: 'var(--line)',
                    color: 'var(--muted)',
                  }}
                >
                  {WALLET_TYPE_DEFAULTS[w.type]?.label || w.type}
                </span>
              </div>

              <div>
                <div className="text-base font-bold truncate">{w.name}</div>
                <div className="text-2xl font-bold mono mt-1">
                  {hideBalance ? 'Rp••••••••' : formatIDR(w.currentBalance)}
                </div>
                <small className="text-xs block mt-1" style={{ color: 'var(--muted)' }}>
                  Saldo awal {formatIDR(w.openingBalance)}
                </small>
              </div>
            </button>
          ))}
        </div>
      )}

      {archivedWallets.length > 0 && (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="mf-link"
          >
            {showArchived ? 'Sembunyikan' : 'Tampilkan'} dompet diarsipkan ({archivedWallets.length})
          </button>
          {showArchived && (
            <div className="mf-wallet-grid mt-2">
              {archivedWallets.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => navigate(`/wallets/${w.id}`)}
                  className="mf-panel text-left opacity-75 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold">{w.name}</div>
                    <div className="text-xs" style={{ color: 'var(--soft)' }}>
                      Diarsipkan
                    </div>
                  </div>
                  <div className="text-sm font-bold mono">{formatIDR(w.currentBalance)}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <ModalSheet open={modalOpen} onClose={() => setModalOpen(false)} title="Dompet baru">
        <form onSubmit={handleCreate} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="w-name" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Nama dompet
            </label>
            <input
              id="w-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Mandiri, BCA, GoPay, Tunai"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="w-type" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Jenis dompet
            </label>
            <select
              id="w-type"
              value={type}
              onChange={(e) => {
                const nextType = e.target.value as WalletType;
                setType(nextType);
                setColor(WALLET_TYPE_DEFAULTS[nextType].color);
              }}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              {Object.entries(WALLET_TYPE_DEFAULTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="w-opening" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Saldo awal
            </label>
            <AmountInput
              id="w-opening"
              value={openingBalance}
              onChange={setOpeningBalance}
              placeholder="0"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="w-date" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Tanggal saldo awal
            </label>
            <input
              id="w-date"
              type="date"
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <Button type="submit" size="lg" className="mt-2" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan dompet'}
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
