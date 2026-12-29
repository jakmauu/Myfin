import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowLeftRight, Plus, Wallet as WalletIcon } from 'lucide-react';
import type { Wallet, WalletType } from '@myfin/shared';
import { formatIDR } from '@myfin/shared';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { AmountInput, Button, Card, EmptyState, ModalSheet } from '../components/ui';
import { DynamicIcon } from '../components/Icon';

const WALLET_TYPE_DEFAULTS: Record<WalletType, { label: string; icon: string; color: string }> = {
  bank: { label: 'Bank Account', icon: 'landmark', color: '#58836A' },
  ewallet: { label: 'E-Wallet', icon: 'smartphone', color: '#7CC6A4' },
  cash: { label: 'Cash', icon: 'banknote', color: '#A5E9B5' },
  savings: { label: 'Savings', icon: 'piggy-bank', color: '#B9EDC8' },
  other: { label: 'Other', icon: 'wallet', color: '#8BB8A8' },
};

export function WalletsPage() {
  const navigate = useNavigate();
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
      showToast(err instanceof Error ? err.message : 'Failed to load wallets', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadWallets();
  }, [loadWallets]);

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
      showToast('Wallet created');
      setModalOpen(false);
      setName('');
      setOpeningBalance('');
      void loadWallets();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create wallet', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3">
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
            <h1 className="text-xl font-bold tracking-tight">Wallets</h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {activeWallets.length} active {activeWallets.length === 1 ? 'wallet' : 'wallets'}
            </p>
          </div>
        </div>

        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" /> New
        </Button>
      </header>

      <Card elevated className="flex items-center justify-between">
        <div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Total Across All Wallets</p>
          <div className="text-2xl font-bold tabular-nums mt-1">{formatIDR(totalBalance)}</div>
        </div>
        {activeWallets.length >= 2 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate('/transactions/new', { state: { transactionType: 'transfer' } })}
          >
            <ArrowLeftRight className="w-4 h-4" /> Transfer
          </Button>
        )}
      </Card>

      {loading ? (
        <Card className="flex flex-col gap-3">
          <div className="skeleton-block h-16 w-full" />
          <div className="skeleton-block h-16 w-full" />
        </Card>
      ) : activeWallets.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="w-5 h-5" />}
          title="No wallets yet"
          description="Add your Bank Mandiri, BCA, GoPay, DANA, or Cash wallet to start tracking."
          action={<Button onClick={() => setModalOpen(true)}>Add Wallet</Button>}
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {activeWallets.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => navigate(`/wallets/${w.id}`)}
              className="w-full rounded-2xl border p-4 flex items-center justify-between text-left transition-colors hover:opacity-95"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--bg-card)', color: w.color || 'var(--accent-primary)' }}
                >
                  <DynamicIcon name={w.icon} className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-base font-semibold truncate">{w.name}</div>
                  <div className="text-xs uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    {WALLET_TYPE_DEFAULTS[w.type]?.label || w.type}
                  </div>
                </div>
              </div>
              <div className="text-base font-bold tabular-nums shrink-0">
                {formatIDR(w.currentBalance)}
              </div>
            </button>
          ))}
        </div>
      )}

      {archivedWallets.length > 0 && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="text-xs font-medium mb-2"
            style={{ color: 'var(--text-secondary)' }}
          >
            {showArchived ? 'Hide' : 'Show'} archived wallets ({archivedWallets.length})
          </button>
          {showArchived && (
            <div className="flex flex-col gap-2">
              {archivedWallets.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => navigate(`/wallets/${w.id}`)}
                  className="w-full rounded-2xl border p-3.5 flex items-center justify-between text-left opacity-70"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <div>
                    <div className="text-sm font-medium">{w.name}</div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Archived</div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums">{formatIDR(w.currentBalance)}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <ModalSheet open={modalOpen} onClose={() => setModalOpen(false)} title="New Wallet">
        <form onSubmit={handleCreate} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="w-name" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Wallet Name
            </label>
            <input
              id="w-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mandiri, BCA, GoPay, Cash"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="w-type" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Type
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
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            >
              {Object.entries(WALLET_TYPE_DEFAULTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="w-opening" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Opening Balance
            </label>
            <AmountInput
              id="w-opening"
              value={openingBalance}
              onChange={setOpeningBalance}
              placeholder="0"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="w-date" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Opening Balance Date
            </label>
            <input
              id="w-date"
              type="date"
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <Button type="submit" size="lg" className="mt-2" disabled={saving}>
            {saving ? 'Creating...' : 'Create Wallet'}
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
