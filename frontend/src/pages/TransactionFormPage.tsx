import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Category,
  InputSource,
  MerchantRule,
  TransactionType,
  Wallet,
} from '@myfin/shared';
import {
  suggestCategory,
  utcIsoToZonedInputs,
  zonedDateTimeToUtcIso,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { AmountInput, Button, Card, ConfirmDialog } from '../components/ui';
import { DynamicIcon } from '../components/Icon';

interface PrefillState {
  transactionType?: TransactionType;
  amount?: number;
  merchant?: string;
  categoryId?: string | null;
  walletId?: string;
  date?: string;
  time?: string;
  notes?: string;
  inputSource?: InputSource;
  receiptReference?: string | null;
}

export function TransactionFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const prefill = (location.state as PrefillState | null) || null;
  const { user } = useAuth();
  const { showToast } = useToast();
  const tz = user?.timezone || 'Asia/Jakarta';

  const nowParts = useMemo(() => utcIsoToZonedInputs(new Date().toISOString(), tz), [tz]);
  const idempotencyKeyRef = useRef(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `tx-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<MerchantRule[]>([]);
  const [recentCategoryIds, setRecentCategoryIds] = useState<string[]>([]);
  const [recentMerchants, setRecentMerchants] = useState<
    Array<{ merchant: string; categoryId: string | null; walletId: string; transactionType: TransactionType }>
  >([]);

  const [txType, setTxType] = useState<TransactionType>(prefill?.transactionType || 'expense');
  const [amountDigits, setAmountDigits] = useState(prefill?.amount ? String(prefill.amount) : '');
  const [walletId, setWalletId] = useState(prefill?.walletId || '');
  const [destWalletId, setDestWalletId] = useState('');
  const [transferFeeDigits, setTransferFeeDigits] = useState('');
  const [categoryId, setCategoryId] = useState<string>(prefill?.categoryId || '');
  const [merchant, setMerchant] = useState(prefill?.merchant || '');
  const [date, setDate] = useState(prefill?.date || nowParts.date);
  const [time, setTime] = useState(prefill?.time || nowParts.time);
  const [notes, setNotes] = useState(prefill?.notes || '');
  const [rememberRule, setRememberRule] = useState(false);
  const [categoryTouched, setCategoryTouched] = useState(Boolean(prefill?.categoryId));

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [wRes, cRes, rRes, sRes] = await Promise.all([
          api.listWallets(isEdit),
          api.listCategories(isEdit),
          api.listMerchantRules(),
          api.getTransactionSuggestions(),
        ]);
        if (!active) return;
        setWallets(wRes.wallets);
        setCategories(cRes.categories);
        setRules(rRes.rules);
        setRecentCategoryIds(sRes.recentCategoryIds);
        setRecentMerchants(sRes.recentMerchants);

        const activeWallets = wRes.wallets.filter((w) => !w.isArchived);

        if (isEdit && id) {
          const txRes = await api.getTransaction(id);
          if (!active) return;
          const t = txRes.transaction;
          setTxType(t.transactionType);
          setAmountDigits(String(t.amount));
          setWalletId(t.walletId);
          setDestWalletId(t.destinationWalletId || '');
          setCategoryId(t.categoryId || '');
          setMerchant(t.merchant);
          const dt = utcIsoToZonedInputs(t.transactionDatetime, tz);
          setDate(dt.date);
          setTime(dt.time);
          setNotes(t.notes || '');
          setCategoryTouched(true);
        } else {
          const defaultW =
            (prefill?.walletId && activeWallets.some((w) => w.id === prefill.walletId)
              ? prefill.walletId
              : null) ||
            (user?.defaultWalletId && activeWallets.some((w) => w.id === user.defaultWalletId)
              ? user.defaultWalletId
              : null) ||
            activeWallets[0]?.id ||
            '';
          setWalletId(defaultW);
          const otherW = activeWallets.find((w) => w.id !== defaultW)?.id || '';
          setDestWalletId(otherW);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load form data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, isEdit, tz, user?.defaultWalletId, prefill?.walletId]);

  const filteredCategories = useMemo(
    () =>
      categories.filter(
        (c) =>
          c.transactionType === (txType === 'income' ? 'income' : 'expense') &&
          (!c.isArchived || c.id === categoryId)
      ),
    [categories, txType, categoryId]
  );

  const recentCats = useMemo(() => {
    const map = new Map(filteredCategories.map((c) => [c.id, c]));
    return recentCategoryIds
      .map((cid) => map.get(cid))
      .filter((c): c is Category => Boolean(c))
      .slice(0, 4);
  }, [filteredCategories, recentCategoryIds]);

  const ruleSuggestion = useMemo(() => {
    if (txType === 'transfer' || !merchant.trim()) return null;
    return suggestCategory(merchant, rules, categories, txType);
  }, [merchant, rules, categories, txType]);

  // Auto-apply deterministic suggestion when user hasn't explicitly chosen a category
  useEffect(() => {
    if (!isEdit && !categoryTouched && ruleSuggestion?.categoryId) {
      setCategoryId(ruleSuggestion.categoryId);
    }
  }, [isEdit, categoryTouched, ruleSuggestion?.categoryId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const amount = Number.parseInt(amountDigits, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError('Please enter a valid amount greater than Rp0.');
      return;
    }
    if (!walletId) {
      setError('Please create or select a wallet first.');
      return;
    }
    if (txType === 'transfer') {
      if (!destWalletId) {
        setError('Please select a destination wallet.');
        return;
      }
      if (destWalletId === walletId) {
        setError('Source and destination wallets must be different.');
        return;
      }
    } else if (!merchant.trim()) {
      setError('Please enter a merchant or short description.');
      return;
    }

    const transferFee = transferFeeDigits ? Number.parseInt(transferFeeDigits, 10) : 0;
    const transactionDatetime = zonedDateTimeToUtcIso(date, time, tz);

    setSaving(true);
    try {
      if (isEdit && id) {
        await api.updateTransaction(id, {
          transactionType: txType,
          amount,
          walletId,
          destinationWalletId: txType === 'transfer' ? destWalletId : null,
          categoryId: txType === 'transfer' ? null : categoryId || null,
          merchant: merchant.trim(),
          notes: notes.trim() || null,
          transactionDatetime,
        });
        showToast('Transaction updated');
      } else {
        await api.createTransaction({
          transactionType: txType,
          amount,
          walletId,
          destinationWalletId: txType === 'transfer' ? destWalletId : null,
          categoryId: txType === 'transfer' ? null : categoryId || null,
          merchant: merchant.trim(),
          notes: notes.trim() || null,
          transactionDatetime,
          inputSource: prefill?.inputSource || 'manual',
          receiptReference: prefill?.receiptReference || null,
          idempotencyKey: idempotencyKeyRef.current,
          transferFee: txType === 'transfer' ? transferFee : 0,
          rememberMerchantRule: rememberRule && txType !== 'transfer' && Boolean(categoryId),
        });
        showToast(
          txType === 'transfer' && transferFee > 0
            ? 'Transfer & fee saved'
            : 'Transaction saved'
        );
      }
      navigate(-1);
    } catch (err) {
      // Preserve form state on recoverable errors
      setError(err instanceof ApiError ? err.message : 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!id) return;
    setDeleting(true);
    try {
      await api.deleteTransaction(id);
      showToast('Transaction deleted');
      navigate('/transactions', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transaction.');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  const activeWallets = wallets.filter((w) => !w.isArchived || w.id === walletId || w.id === destWalletId);

  return (
    <div className="flex flex-col gap-4 pb-6">
      <header className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              {isEdit ? 'Edit Transaction' : 'Add Transaction'}
            </h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {isEdit ? 'Balances recalculate automatically' : 'Fast manual entry'}
            </p>
          </div>
        </div>

        {isEdit && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            aria-label="Delete transaction"
            className="w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{
              backgroundColor: 'var(--color-danger-bg)',
              borderColor: 'var(--color-danger-border)',
              color: 'var(--color-expense)',
            }}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </header>

      {loading ? (
        <Card className="flex flex-col gap-4">
          <div className="skeleton-block h-12 w-full" />
          <div className="skeleton-block h-16 w-full" />
          <div className="skeleton-block h-12 w-full" />
        </Card>
      ) : activeWallets.length === 0 ? (
        <Card className="text-center py-6">
          <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
            Create at least one wallet before recording transactions.
          </p>
          <Button onClick={() => navigate('/wallets')}>Go to Wallets</Button>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Segmented Transaction Type Selector */}
          <div
            role="radiogroup"
            aria-label="Transaction type"
            className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {(['expense', 'income', 'transfer'] as TransactionType[]).map((type) => {
              const selected = txType === type;
              return (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setTxType(type);
                    if (type !== txType) {
                      setCategoryId('');
                      setCategoryTouched(false);
                    }
                  }}
                  className="min-h-[42px] rounded-xl text-sm font-semibold capitalize transition-colors"
                  style={{
                    backgroundColor: selected ? 'var(--bg-card)' : 'transparent',
                    color: selected
                      ? type === 'income'
                        ? 'var(--color-income)'
                        : type === 'expense'
                          ? 'var(--color-expense)'
                          : 'var(--accent-primary)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {type}
                </button>
              );
            })}
          </div>

          {/* Large Amount Input */}
          <Card className="flex flex-col gap-2">
            <label htmlFor="tx-amount" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Amount
            </label>
            <AmountInput
              id="tx-amount"
              value={amountDigits}
              onChange={setAmountDigits}
              placeholder="25.000"
              large
              autoFocus={!isEdit}
            />
          </Card>

          {/* Wallet Selection */}
          <Card className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tx-wallet" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {txType === 'transfer' ? 'From Wallet' : 'Wallet'}
              </label>
              <select
                id="tx-wallet"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl border outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} {w.isArchived ? '(Archived)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {txType === 'transfer' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="tx-dest-wallet" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    To Wallet
                  </label>
                  <select
                    id="tx-dest-wallet"
                    value={destWalletId}
                    onChange={(e) => setDestWalletId(e.target.value)}
                    required
                    className="w-full min-h-[48px] px-3.5 rounded-xl border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <option value="">Select destination wallet</option>
                    {activeWallets
                      .filter((w) => w.id !== walletId)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} {w.isArchived ? '(Archived)' : ''}
                        </option>
                      ))}
                  </select>
                </div>

                {!isEdit && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="tx-fee" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Transfer Fee (optional — recorded separately as expense)
                    </label>
                    <AmountInput
                      id="tx-fee"
                      value={transferFeeDigits}
                      onChange={setTransferFeeDigits}
                      placeholder="0"
                    />
                  </div>
                )}
              </>
            )}

            {/* Merchant / Description */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tx-merchant" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {txType === 'transfer' ? 'Description (optional)' : 'Merchant or Description'}
              </label>
              <input
                id="tx-merchant"
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                required={txType !== 'transfer'}
                placeholder={txType === 'transfer' ? 'e.g. Top up GoPay' : 'e.g. Coffee Shop, Makan siang'}
                enterKeyHint="next"
                className="w-full min-h-[48px] px-3.5 rounded-xl border outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              {!isEdit && txType !== 'transfer' && recentMerchants.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {recentMerchants
                    .filter((m) => m.transactionType === txType)
                    .slice(0, 5)
                    .map((m) => (
                      <button
                        key={m.merchant}
                        type="button"
                        onClick={() => {
                          setMerchant(m.merchant);
                          if (m.categoryId) {
                            setCategoryId(m.categoryId);
                            setCategoryTouched(true);
                          }
                        }}
                        className="text-xs px-2.5 py-1.5 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {m.merchant}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Category Selection (Expense & Income) */}
            {txType !== 'transfer' && (
              <div className="flex flex-col gap-2">
                <label htmlFor="tx-category" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Category
                </label>

                {recentCats.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {recentCats.map((cat) => {
                      const active = categoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setCategoryId(cat.id);
                            setCategoryTouched(true);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl border font-medium"
                          style={{
                            backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-card)',
                            borderColor: active ? 'transparent' : 'var(--border-subtle)',
                            color: active ? 'var(--accent-primary-text)' : 'var(--text-main)',
                          }}
                        >
                          <DynamicIcon name={cat.icon} className="w-3.5 h-3.5" />
                          {cat.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <select
                  id="tx-category"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    setCategoryTouched(true);
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <option value="">Uncategorized</option>
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {ruleSuggestion?.categoryId && (
                  <div
                    className="flex items-center gap-2 text-xs px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span>
                      Rule match ({ruleSuggestion.matchType}):{' '}
                      <strong style={{ color: 'var(--text-main)' }}>
                        {ruleSuggestion.matchedPattern} → {ruleSuggestion.categoryName}
                      </strong>
                    </span>
                  </div>
                )}

                {!isEdit && merchant.trim().length >= 2 && categoryId && (
                  <label className="flex items-center gap-2.5 text-xs pt-1 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                    <input
                      type="checkbox"
                      checked={rememberRule}
                      onChange={(e) => setRememberRule(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Remember "{merchant.trim()}" for this category in future transactions</span>
                  </label>
                )}
              </div>
            )}

            {/* Date & Time */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tx-date" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Date
                </label>
                <input
                  id="tx-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full min-h-[48px] px-3 rounded-xl border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="tx-time" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Time
                </label>
                <input
                  id="tx-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  className="w-full min-h-[48px] px-3 rounded-xl border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>
            </div>

            {/* Notes */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tx-notes" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Note (optional)
              </label>
              <textarea
                id="tx-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional details..."
                className="w-full px-3.5 py-2.5 rounded-xl border outline-none resize-y"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>
          </Card>

          {error && (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--color-danger-bg)',
                borderColor: 'var(--color-danger-border)',
                color: 'var(--color-expense)',
              }}
            >
              {error}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={saving}>
            <Check className="w-4 h-4" />
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Transaction'}
          </Button>
        </form>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
        title="Delete Transaction?"
        message="This will permanently remove the transaction and automatically reverse its effect on wallet balances."
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </div>
  );
}
