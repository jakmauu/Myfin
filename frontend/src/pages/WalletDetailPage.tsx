import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Edit3,
  Scale,
} from 'lucide-react';
import type { Transaction, WalletDetail } from '@myfin/shared';
import { formatDateTimeInTz, formatIDR } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { AmountInput, Button, Card, ConfirmDialog, ModalSheet } from '../components/ui';
import { TransactionRow } from '../components/TransactionRow';

export function WalletDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, notifyDataChanged } = useAuth();
  const { showToast } = useToast();
  const tz = user?.timezone || 'Asia/Jakarta';

  const [wallet, setWallet] = useState<WalletDetail | null>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [targetDigits, setTargetDigits] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [archiveConfirm, setArchiveConfirm] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [wRes, tRes] = await Promise.all([
        api.getWallet(id),
        api.listTransactions({ walletId: id, limit: 30, sort: 'newest' }),
      ]);
      setWallet(wRes.wallet);
      setTxs(tRes.items);
      setEditName(wRes.wallet.name);
      setTargetDigits(String(Math.max(0, wRes.wallet.currentBalance)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load wallet', 'error');
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !adjustReason.trim()) return;
    setAdjusting(true);
    try {
      await api.adjustWalletBalance(id, Number.parseInt(targetDigits || '0', 10), adjustReason.trim());
      showToast('Balance adjustment recorded');
      setAdjustOpen(false);
      setAdjustReason('');
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Adjustment failed', 'error');
    } finally {
      setAdjusting(false);
    }
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !editName.trim()) return;
    setSavingEdit(true);
    try {
      await api.updateWallet(id, { name: editName.trim() });
      showToast('Wallet updated');
      setEditOpen(false);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleArchive() {
    if (!id || !wallet) return;
    try {
      await api.archiveWallet(id, !wallet.isArchived);
      showToast(wallet.isArchived ? 'Wallet restored' : 'Wallet archived');
      setArchiveConfirm(false);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  }

  if (loading || !wallet) {
    return (
      <div className="flex flex-col gap-4">
        <div className="skeleton-block h-12 w-40" />
        <div className="skeleton-block h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/wallets')}
            aria-label="Back to wallets"
            className="w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight">{wallet.name}</h1>
            <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
              {wallet.type} {wallet.isArchived ? '· Archived' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            aria-label="Edit wallet"
            className="w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Edit3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setArchiveConfirm(true)}
            aria-label={wallet.isArchived ? 'Unarchive wallet' : 'Archive wallet'}
            className="w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Archive className="w-4 h-4" />
          </button>
        </div>
      </header>

      <Card elevated className="p-5">
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Current Balance</p>
        <div className="text-3xl font-bold tabular-nums mt-1 mb-4">
          {formatIDR(wallet.currentBalance)}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-3 border-t text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>Income</span>
            <div className="text-sm font-semibold tabular-nums mt-0.5" style={{ color: 'var(--color-income)' }}>
              {formatIDR(wallet.totalIncome)}
            </div>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>Expenses</span>
            <div className="text-sm font-semibold tabular-nums mt-0.5" style={{ color: 'var(--color-expense)' }}>
              {formatIDR(wallet.totalExpense)}
            </div>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>Transfers In / Out</span>
            <div className="text-sm font-semibold tabular-nums mt-0.5">
              +{formatIDR(wallet.totalTransfersIn)} / -{formatIDR(wallet.totalTransfersOut)}
            </div>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>Opening Balance</span>
            <div className="text-sm font-semibold tabular-nums mt-0.5">
              {formatIDR(wallet.openingBalance)}
            </div>
          </div>
        </div>

        {!wallet.isArchived && (
          <div className="mt-4 pt-3 border-t flex gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => setAdjustOpen(true)}>
              <Scale className="w-4 h-4" /> Adjust Balance
            </Button>
          </div>
        )}
      </Card>

      {wallet.adjustments.length > 0 && (
        <Card>
          <h2 className="text-sm font-semibold mb-2">Balance Adjustment Audit Log</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {wallet.adjustments.map((adj) => (
              <div key={adj.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-sm">{adj.reason}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    {formatDateTimeInTz(adj.adjustedAt, tz)} · {formatIDR(adj.previousBalance)} → {formatIDR(adj.newBalance)}
                  </div>
                </div>
                <div
                  className="font-semibold tabular-nums text-sm"
                  style={{ color: adj.delta >= 0 ? 'var(--color-income)' : 'var(--color-expense)' }}
                >
                  {formatIDR(adj.delta, { signed: true })}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="text-sm font-semibold mb-1">Wallet Transactions ({wallet.transactionCount})</h2>
        {txs.length === 0 ? (
          <p className="text-sm py-4 text-center" style={{ color: 'var(--text-secondary)' }}>
            No transactions recorded for this wallet yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {txs.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                showWallet={false}
                onClick={() => navigate(`/transactions/edit/${tx.id}`)}
              />
            ))}
          </div>
        )}
      </Card>

      <ModalSheet
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Safe Balance Adjustment"
        subtitle="Creates an audited adjustment record without altering analytics"
      >
        <form onSubmit={handleAdjust} className="flex flex-col gap-3.5">
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Current calculated balance: <strong className="tabular-nums">{formatIDR(wallet.currentBalance)}</strong>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="adj-target" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Actual Balance
            </label>
            <AmountInput id="adj-target" value={targetDigits} onChange={setTargetDigits} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="adj-reason" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Reason (required for audit log)
            </label>
            <input
              id="adj-reason"
              type="text"
              required
              minLength={2}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="e.g. Monthly bank statement reconciliation"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <Button type="submit" size="lg" disabled={adjusting}>
            {adjusting ? 'Saving...' : 'Record Adjustment'}
          </Button>
        </form>
      </ModalSheet>

      <ModalSheet open={editOpen} onClose={() => setEditOpen(false)} title="Rename Wallet">
        <form onSubmit={handleRename} className="flex flex-col gap-3.5">
          <input
            type="text"
            required
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            className="min-h-[46px] px-3.5 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
          />
          <Button type="submit" disabled={savingEdit}>
            {savingEdit ? 'Saving...' : 'Save Name'}
          </Button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={archiveConfirm}
        onClose={() => setArchiveConfirm(false)}
        onConfirm={() => void handleToggleArchive()}
        title={wallet.isArchived ? 'Restore Wallet?' : 'Archive Wallet?'}
        message={
          wallet.isArchived
            ? 'This wallet will become available again for new transactions.'
            : 'Historical transactions remain completely intact, and this wallet will be hidden from new transaction pickers.'
        }
        confirmLabel={wallet.isArchived ? 'Restore' : 'Archive'}
      />
    </div>
  );
}
