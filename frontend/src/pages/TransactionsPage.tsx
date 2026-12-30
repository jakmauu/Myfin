import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Download,
  Edit3,
  Filter,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Category, Transaction, TransactionType, Wallet } from '@myfin/shared';
import {
  formatDateTimeInTz,
  formatGroupHeader,
  formatIDR,
  getDateKeyInTz,
  shiftDateKey,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../services/api';
import { Button, ConfirmDialog, EmptyState, ModalSheet, PageHeader } from '../components/ui';
import { TransactionRow } from '../components/TransactionRow';

const PAGE_SIZE = 30;

export function TransactionsPage() {
  const { user, dataVersion, notifyDataChanged } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const initialWallet = (location.state as { walletId?: string } | null)?.walletId || '';
  const tz = user?.timezone || 'Asia/Jakarta';

  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('');
  const [walletFilter, setWalletFilter] = useState(initialWallet);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'amount_desc' | 'amount_asc'>('newest');

  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    Promise.all([api.listWallets(true), api.listCategories(true)])
      .then(([wRes, cRes]) => {
        setWallets(wRes.wallets);
        setCategories(cRes.categories);
      })
      .catch(() => {});
  }, []);

  const fetchList = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await api.listTransactions({
          search: debouncedSearch || undefined,
          type: typeFilter || undefined,
          walletId: walletFilter || undefined,
          categoryId: categoryFilter || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          sort,
          limit: PAGE_SIZE,
          offset,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotal(res.total);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat transaksi', 'error');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [debouncedSearch, typeFilter, walletFilter, categoryFilter, startDate, endDate, sort, showToast]
  );

  useEffect(() => {
    void fetchList(0, false);
  }, [fetchList, dataVersion]);

  const activeFilterCount = [typeFilter, walletFilter, categoryFilter, startDate, endDate].filter(
    Boolean
  ).length;

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfer = 0;
    for (const tx of items) {
      if (tx.transactionType === 'income') income += tx.amount;
      else if (tx.transactionType === 'expense') expense += tx.amount;
      else transfer += tx.amount;
    }
    return { income, expense, transfer };
  }, [items]);

  const grouped = useMemo(() => {
    const todayKey = getDateKeyInTz(new Date(), tz);
    const yesterdayKey = shiftDateKey(todayKey, -1);

    if (sort === 'amount_desc' || sort === 'amount_asc') {
      return [{ key: 'sorted', label: `${total} TRANSAKSI`, items }];
    }

    const groups: Array<{ key: string; label: string; items: Transaction[] }> = [];
    const map = new Map<string, Transaction[]>();

    for (const tx of items) {
      const dateKey = getDateKeyInTz(tx.transactionDatetime, tz);
      const list = map.get(dateKey);
      if (list) list.push(tx);
      else map.set(dateKey, [tx]);
    }

    for (const [dateKey, txs] of map.entries()) {
      groups.push({
        key: dateKey,
        label: formatGroupHeader(dateKey, todayKey, yesterdayKey),
        items: txs,
      });
    }
    return groups;
  }, [items, tz, sort, total]);

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteTransaction(deleteTarget.id);
      showToast('Transaksi dihapus.');
      setDeleteTarget(null);
      setSelectedTx(null);
      notifyDataChanged();
      void fetchList(0, false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    } finally {
      setDeleting(false);
    }
  }

  function clearFilters() {
    setTypeFilter('');
    setWalletFilter('');
    setCategoryFilter('');
    setStartDate('');
    setEndDate('');
    setSort('newest');
  }

  const csvUrl = `/api/export/transactions${
    startDate || endDate
      ? `?${new URLSearchParams({
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        }).toString()}`
      : ''
  }`;

  return (
    <div className="page-enter">
      <PageHeader
        title="Riwayat transaksi"
        subtitle={`${total} transaksi tercatat`}
      />

      {/* Summary Metric Row */}
      <div className="mf-metric-row">
        <div className="mf-metric">
          <small>Pemasukan</small>
          <strong className="positive mono">{formatIDR(summary.income)}</strong>
        </div>
        <div className="mf-metric">
          <small>Pengeluaran</small>
          <strong className="negative mono">{formatIDR(summary.expense)}</strong>
        </div>
        <div className="mf-metric">
          <small>Transfer</small>
          <strong className="mono">{formatIDR(summary.transfer)}</strong>
        </div>
      </div>

      {/* Search, Filter & Type Controls */}
      <div className="flex flex-col gap-3 mb-4">
        <search className="flex items-center gap-2">
          <div
            className="flex-1 flex items-center gap-2 px-3.5 rounded-[14px] border min-h-[44px]"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
            }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--soft)' }} />
            <input
              type="search"
              aria-label="Cari transaksi"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari merchant atau catatan..."
              className="w-full bg-transparent border-0 outline-none text-sm"
            />
            {search && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setSearch('')}
                className="p-1"
                style={{ color: 'var(--soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <Button
            variant="secondary"
            onClick={() => setFilterOpen(true)}
            aria-label="Buka filter"
            style={
              activeFilterCount > 0
                ? { borderColor: 'var(--accent)', color: 'var(--accent)' }
                : undefined
            }
          >
            <Filter className="w-4 h-4" />
            <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </Button>
        </search>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="mf-seg flex-1 max-w-md" role="group" aria-label="Filter jenis transaksi">
            {(
              [
                { value: '', label: 'Semua' },
                { value: 'expense', label: 'Keluar' },
                { value: 'income', label: 'Masuk' },
                { value: 'transfer', label: 'Transfer' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={() => setTypeFilter(pill.value)}
                className={typeFilter === pill.value ? 'active' : ''}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => window.location.assign(csvUrl)}
            className="mf-link"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* Transaction Groups */}
      {loading ? (
        <section className="mf-panel flex flex-col gap-3">
          <div className="skeleton-block h-14 w-full" />
          <div className="skeleton-block h-14 w-full" />
          <div className="skeleton-block h-14 w-full" />
        </section>
      ) : items.length === 0 ? (
        <section className="mf-panel">
          <EmptyState
            icon={<ArrowLeftRight className="w-5 h-5" />}
            title="Tidak ada transaksi yang cocok"
            description={
              activeFilterCount > 0 || debouncedSearch
                ? 'Coba bersihkan kata kunci atau filter pencarian.'
                : 'Semua pengeluaran, pemasukan, dan transfer yang kamu catat akan tampil di sini.'
            }
            action={
              activeFilterCount > 0 || debouncedSearch ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    clearFilters();
                  }}
                >
                  Reset filter
                </Button>
              ) : (
                <Button size="sm" onClick={() => navigate('/transactions/new')}>
                  Catat transaksi
                </Button>
              )
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map((group) => (
            <section key={group.key} className="mf-panel">
              <div className="mf-panel-head !mb-2">
                <h2 className="!text-xs uppercase tracking-wider" style={{ color: 'var(--soft)' }}>
                  {group.label}
                </h2>
                <small>{group.items.length} item</small>
              </div>
              <div>
                {group.items.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onClick={() => setSelectedTx(tx)} />
                ))}
              </div>
            </section>
          ))}

          {items.length < total && (
            <Button
              variant="secondary"
              onClick={() => void fetchList(items.length, true)}
              disabled={loadingMore}
            >
              {loadingMore ? 'Memuat...' : `Muat lagi (${total - items.length} tersisa)`}
            </Button>
          )}
        </div>
      )}

      {/* Filter Sheet */}
      <ModalSheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter & Urutkan">
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="f-wallet" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Dompet
            </label>
            <select
              id="f-wallet"
              value={walletFilter}
              onChange={(e) => setWalletFilter(e.target.value)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              <option value="">Semua dompet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} {w.isArchived ? '(Arsip)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="f-cat" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Kategori
            </label>
            <select
              id="f-cat"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              <option value="">Semua kategori</option>
              <option value="uncategorized">Tanpa kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.transactionType})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="f-start" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Dari tanggal
              </label>
              <input
                id="f-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="f-end" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Sampai tanggal
              </label>
              <input
                id="f-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="f-sort" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Urutkan
            </label>
            <select
              id="f-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              <option value="newest">Terbaru dulu</option>
              <option value="oldest">Terlama dulu</option>
              <option value="amount_desc">Nominal terbesar</option>
              <option value="amount_asc">Nominal terkecil</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <Button variant="secondary" onClick={clearFilters}>
              Reset
            </Button>
            <Button onClick={() => setFilterOpen(false)}>Terapkan</Button>
          </div>
        </div>
      </ModalSheet>

      {/* Transaction Detail Sheet */}
      <ModalSheet
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title={selectedTx?.merchant || 'Detail transaksi'}
        subtitle={selectedTx ? formatDateTimeInTz(selectedTx.transactionDatetime, tz) : undefined}
      >
        {selectedTx && (
          <div className="flex flex-col gap-4">
            <div
              className="rounded-2xl p-4 text-center border"
              style={{ backgroundColor: 'var(--surface2)', borderColor: 'var(--edge)' }}
            >
              <div className="text-xs uppercase tracking-wider mb-1" style={{ color: 'var(--muted)' }}>
                {selectedTx.transactionType}
              </div>
              <div
                className={`text-3xl font-bold mono ${
                  selectedTx.transactionType === 'income'
                    ? 'positive'
                    : selectedTx.transactionType === 'expense'
                      ? 'negative'
                      : ''
                }`}
              >
                {selectedTx.transactionType === 'income'
                  ? formatIDR(selectedTx.amount, { signed: true })
                  : selectedTx.transactionType === 'expense'
                    ? formatIDR(-selectedTx.amount)
                    : formatIDR(selectedTx.amount)}
              </div>
            </div>

            <dl className="divide-y text-sm" style={{ borderColor: 'var(--line)' }}>
              <div className="flex justify-between py-2.5">
                <dt style={{ color: 'var(--muted)' }}>Dompet</dt>
                <dd className="font-semibold">
                  {selectedTx.transactionType === 'transfer'
                    ? `${selectedTx.walletName} → ${selectedTx.destinationWalletName}`
                    : selectedTx.walletName}
                </dd>
              </div>
              {selectedTx.transactionType !== 'transfer' && (
                <div className="flex justify-between py-2.5">
                  <dt style={{ color: 'var(--muted)' }}>Kategori</dt>
                  <dd className="font-semibold">{selectedTx.categoryName || 'Tanpa kategori'}</dd>
                </div>
              )}
              <div className="flex justify-between py-2.5">
                <dt style={{ color: 'var(--muted)' }}>Sumber input</dt>
                <dd className="font-semibold capitalize">{selectedTx.inputSource.replace('_', ' ')}</dd>
              </div>
              {selectedTx.receiptReference && (
                <div className="flex justify-between py-2.5">
                  <dt style={{ color: 'var(--muted)' }}>Referensi</dt>
                  <dd className="mono text-xs">{selectedTx.receiptReference}</dd>
                </div>
              )}
              {selectedTx.notes && (
                <div className="py-2.5">
                  <dt className="mb-1" style={{ color: 'var(--muted)' }}>Catatan</dt>
                  <dd className="text-sm">{selectedTx.notes}</dd>
                </div>
              )}
            </dl>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button variant="danger" onClick={() => setDeleteTarget(selectedTx)}>
                <Trash2 className="w-4 h-4" /> Hapus
              </Button>
              <Button
                onClick={() => {
                  const txId = selectedTx.id;
                  setSelectedTx(null);
                  navigate(`/transactions/edit/${txId}`);
                }}
              >
                <Edit3 className="w-4 h-4" /> Edit
              </Button>
            </div>
          </div>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirmed()}
        title="Hapus transaksi?"
        message={`Hapus "${deleteTarget?.merchant}" (${deleteTarget ? formatIDR(deleteTarget.amount) : ''})? Saldo dompet dan analitik akan dihitung ulang otomatis.`}
        confirmLabel="Hapus"
        destructive
        loading={deleting}
      />
    </div>
  );
}
