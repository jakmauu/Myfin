import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Edit3,
  Filter,
  Plus,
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
import { Button, Card, ConfirmDialog, EmptyState, ModalSheet } from '../components/ui';
import { TransactionRow } from '../components/TransactionRow';

const PAGE_SIZE = 30;

export function TransactionsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';

  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('');
  const [walletFilter, setWalletFilter] = useState('');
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
        showToast(err instanceof Error ? err.message : 'Failed to load transactions', 'error');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [debouncedSearch, typeFilter, walletFilter, categoryFilter, startDate, endDate, sort, showToast]
  );

  useEffect(() => {
    void fetchList(0, false);
  }, [fetchList]);

  const activeFilterCount = [typeFilter, walletFilter, categoryFilter, startDate, endDate].filter(
    Boolean
  ).length;

  const grouped = useMemo(() => {
    const todayKey = getDateKeyInTz(new Date(), tz);
    const yesterdayKey = shiftDateKey(todayKey, -1);

    if (sort === 'amount_desc' || sort === 'amount_asc') {
      return [{ key: 'sorted', label: `${total} TRANSACTIONS`, items }];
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
      showToast('Transaction deleted');
      setDeleteTarget(null);
      setSelectedTx(null);
      void fetchList(0, false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete', 'error');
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

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">History</h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {total} recorded {total === 1 ? 'transaction' : 'transactions'}
          </p>
        </div>
        <Button size="sm" onClick={() => navigate('/transactions/new')}>
          <Plus className="w-4 h-4" /> Add
        </Button>
      </header>

      {/* Search & Filter Row */}
      <search className="flex items-center gap-2">
        <div
          className="flex-1 flex items-center gap-2 px-3.5 rounded-2xl border min-h-[46px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="search"
            aria-label="Search transactions"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search merchant or note..."
            className="w-full bg-transparent border-0 outline-none text-sm"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch('')}
              className="p-1"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          aria-label="Open filters"
          className="min-h-[46px] px-3.5 rounded-2xl border flex items-center gap-1.5 text-sm font-medium shrink-0"
          style={{
            backgroundColor: activeFilterCount > 0 ? 'var(--bg-card)' : 'var(--bg-surface)',
            borderColor: activeFilterCount > 0 ? 'var(--accent-primary)' : 'var(--border-subtle)',
            color: activeFilterCount > 0 ? 'var(--accent-primary)' : 'var(--text-main)',
          }}
        >
          <Filter className="w-4 h-4" />
          <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </search>

      {/* Quick Type Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
        {(
          [
            { value: '', label: 'All' },
            { value: 'expense', label: 'Expenses' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfers' },
          ] as const
        ).map((pill) => {
          const active = typeFilter === pill.value;
          return (
            <button
              key={pill.label}
              type="button"
              onClick={() => setTypeFilter(pill.value)}
              className="min-h-[36px] px-3.5 rounded-xl border text-xs font-medium shrink-0"
              style={{
                backgroundColor: active ? 'var(--bg-card)' : 'var(--bg-surface)',
                borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Transaction Groups */}
      {loading ? (
        <Card className="flex flex-col gap-3">
          <div className="skeleton-block h-14 w-full" />
          <div className="skeleton-block h-14 w-full" />
          <div className="skeleton-block h-14 w-full" />
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="w-5 h-5" />}
          title="No matching transactions"
          description={
            activeFilterCount > 0 || debouncedSearch
              ? 'Try clearing your search or filters.'
              : 'Your recorded expenses, income, and transfers will appear here.'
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
                Reset Filters
              </Button>
            ) : (
              <Button size="sm" onClick={() => navigate('/transactions/new')}>
                Add Transaction
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map((group) => (
            <section key={group.key} className="flex flex-col gap-1.5">
              <h2
                className="text-[11px] font-semibold tracking-wider px-1"
                style={{ color: 'var(--text-muted)' }}
              >
                {group.label}
              </h2>
              <Card className="py-1.5 px-4">
                <div className="divide-y divide-[var(--border-subtle)]">
                  {group.items.map((tx) => (
                    <TransactionRow key={tx.id} tx={tx} onClick={() => setSelectedTx(tx)} />
                  ))}
                </div>
              </Card>
            </section>
          ))}

          {items.length < total && (
            <Button
              variant="secondary"
              onClick={() => void fetchList(items.length, true)}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading...' : `Load More (${total - items.length} remaining)`}
            </Button>
          )}
        </div>
      )}

      {/* Filter Sheet */}
      <ModalSheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter & Sort">
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="f-wallet" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Wallet
            </label>
            <select
              id="f-wallet"
              value={walletFilter}
              onChange={(e) => setWalletFilter(e.target.value)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            >
              <option value="">All wallets</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} {w.isArchived ? '(Archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="f-cat" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Category
            </label>
            <select
              id="f-cat"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            >
              <option value="">All categories</option>
              <option value="uncategorized">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.transactionType})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="f-start" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                From Date
              </label>
              <input
                id="f-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="f-end" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                To Date
              </label>
              <input
                id="f-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="f-sort" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Sort By
            </label>
            <select
              id="f-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="amount_desc">Largest amount</option>
              <option value="amount_asc">Smallest amount</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <Button variant="secondary" onClick={clearFilters}>
              Reset
            </Button>
            <Button onClick={() => setFilterOpen(false)}>Apply</Button>
          </div>
        </div>
      </ModalSheet>

      {/* Transaction Detail Sheet */}
      <ModalSheet
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title={selectedTx?.merchant || 'Transaction Details'}
        subtitle={selectedTx ? formatDateTimeInTz(selectedTx.transactionDatetime, tz) : undefined}
      >
        {selectedTx && (
          <div className="flex flex-col gap-4">
            <div
              className="rounded-2xl p-4 text-center border"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-xs uppercase tracking-wider mb-1" style={{ color: 'var(--text-secondary)' }}>
                {selectedTx.transactionType}
              </div>
              <div
                className="text-3xl font-bold tabular-nums"
                style={{
                  color:
                    selectedTx.transactionType === 'income'
                      ? 'var(--color-income)'
                      : selectedTx.transactionType === 'expense'
                        ? 'var(--color-expense)'
                        : 'var(--color-transfer)',
                }}
              >
                {selectedTx.transactionType === 'income'
                  ? formatIDR(selectedTx.amount, { signed: true })
                  : selectedTx.transactionType === 'expense'
                    ? formatIDR(-selectedTx.amount)
                    : formatIDR(selectedTx.amount)}
              </div>
            </div>

            <dl className="divide-y text-sm" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex justify-between py-2.5">
                <dt style={{ color: 'var(--text-secondary)' }}>Wallet</dt>
                <dd className="font-medium">
                  {selectedTx.transactionType === 'transfer'
                    ? `${selectedTx.walletName} → ${selectedTx.destinationWalletName}`
                    : selectedTx.walletName}
                </dd>
              </div>
              {selectedTx.transactionType !== 'transfer' && (
                <div className="flex justify-between py-2.5">
                  <dt style={{ color: 'var(--text-secondary)' }}>Category</dt>
                  <dd className="font-medium">{selectedTx.categoryName || 'Uncategorized'}</dd>
                </div>
              )}
              <div className="flex justify-between py-2.5">
                <dt style={{ color: 'var(--text-secondary)' }}>Input Source</dt>
                <dd className="font-medium capitalize">{selectedTx.inputSource.replace('_', ' ')}</dd>
              </div>
              {selectedTx.receiptReference && (
                <div className="flex justify-between py-2.5">
                  <dt style={{ color: 'var(--text-secondary)' }}>Reference</dt>
                  <dd className="font-mono text-xs">{selectedTx.receiptReference}</dd>
                </div>
              )}
              {selectedTx.notes && (
                <div className="py-2.5">
                  <dt className="mb-1" style={{ color: 'var(--text-secondary)' }}>Notes</dt>
                  <dd className="text-sm">{selectedTx.notes}</dd>
                </div>
              )}
            </dl>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                variant="danger"
                onClick={() => setDeleteTarget(selectedTx)}
              >
                <Trash2 className="w-4 h-4" /> Delete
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
        title="Delete Transaction?"
        message={`Delete "${deleteTarget?.merchant}" (${deleteTarget ? formatIDR(deleteTarget.amount) : ''})? Wallet balances will be recalculated immediately.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </div>
  );
}
