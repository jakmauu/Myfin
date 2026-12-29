import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, PieChart, Plus, Trash2 } from 'lucide-react';
import type { BudgetItem, BudgetsResponse, Category } from '@myfin/shared';
import {
  formatIDR,
  formatPeriodLabel,
  getNextPeriod,
  getPeriodInTz,
  getPreviousPeriod,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import {
  AmountInput,
  Button,
  Card,
  EmptyState,
  ModalSheet,
  SegmentedProgressBar,
} from '../components/ui';
import { DynamicIcon } from '../components/Icon';

export function BudgetsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const tz = user?.timezone || 'Asia/Jakarta';

  const [period, setPeriod] = useState(() => getPeriodInTz(new Date(), tz));
  const [data, setData] = useState<BudgetsResponse | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [isOverallMode, setIsOverallMode] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [amountDigits, setAmountDigits] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, cRes] = await Promise.all([
        api.getBudgets(period),
        api.listCategories(false, 'expense'),
      ]);
      setData(bRes);
      setCategories(cRes.categories);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load budgets', 'error');
    } finally {
      setLoading(false);
    }
  }, [period, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openOverallEditor() {
    setEditingBudget(data?.overall ?? null);
    setIsOverallMode(true);
    setSelectedCategoryId('');
    setAmountDigits(data?.overall ? String(data.overall.amount) : '');
    setModalOpen(true);
  }

  function openAddCategoryBudget() {
    const usedIds = new Set((data?.categories ?? []).map((b) => b.categoryId));
    const firstUnused = categories.find((c) => !usedIds.has(c.id));
    setEditingBudget(null);
    setIsOverallMode(false);
    setSelectedCategoryId(firstUnused?.id || categories[0]?.id || '');
    setAmountDigits('');
    setModalOpen(true);
  }

  function openEditCategoryBudget(item: BudgetItem) {
    setEditingBudget(item);
    setIsOverallMode(false);
    setSelectedCategoryId(item.categoryId || '');
    setAmountDigits(String(item.amount));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number.parseInt(amountDigits, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      showToast('Enter a positive budget amount', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingBudget) {
        await api.updateBudget(editingBudget.id, amount);
      } else {
        await api.upsertBudget({
          period,
          categoryId: isOverallMode ? null : selectedCategoryId || null,
          amount,
        });
      }
      showToast('Budget saved');
      setModalOpen(false);
      void loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save budget', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(budgetId: string) {
    try {
      await api.deleteBudget(budgetId);
      showToast('Budget removed');
      setModalOpen(false);
      void loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete budget', 'error');
    }
  }

  const overall = data?.overall;
  const overallRemainingPct =
    overall && overall.amount > 0
      ? Math.max(0, Math.round(((overall.amount - overall.spent) / overall.amount) * 100))
      : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Header matching Reference Screen 04 */}
      <header className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Monthly Budget</h1>
          <div className="flex items-center gap-1.5 mt-0.5">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setPeriod((p) => getPreviousPeriod(p))}
              className="p-1 -ml-1 rounded-lg"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {formatPeriodLabel(period)}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setPeriod((p) => getNextPeriod(p))}
              className="p-1 rounded-lg"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <Button size="sm" variant="secondary" onClick={openOverallEditor}>
          <Edit3 className="w-3.5 h-3.5" /> Edit Budget
        </Button>
      </header>

      {/* Overall Monthly Budget Card */}
      <Card elevated className="p-5">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Total Expense Budget
          </span>
          {overall && (
            <span
              className="text-xs font-semibold tabular-nums"
              style={{
                color:
                  overall.status === 'over' || overall.status === 'reached'
                    ? 'var(--color-expense)'
                    : overall.status === 'approaching'
                      ? 'var(--color-warning)'
                      : 'var(--color-income)',
              }}
            >
              {overall.utilizationPercent}%
            </span>
          )}
        </div>

        {loading ? (
          <div className="skeleton-block h-14 w-full mt-2" />
        ) : overall ? (
          <>
            <div className="flex items-baseline gap-1.5 flex-wrap mb-3">
              <span className="text-2xl font-bold tabular-nums">{formatIDR(overall.spent)}</span>
              <span className="text-sm tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                / {formatIDR(overall.amount)}
              </span>
            </div>

            <div className="h-2.5 rounded-full overflow-hidden mb-2.5" style={{ backgroundColor: 'var(--bg-input)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, overall.utilizationPercent)}%`,
                  backgroundColor:
                    overall.status === 'over' || overall.status === 'reached'
                      ? 'var(--color-expense)'
                      : overall.status === 'approaching'
                        ? 'var(--color-warning)'
                        : 'var(--color-income)',
                }}
              />
            </div>

            <div className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {overall.remaining >= 0 ? (
                <>
                  Remaining: <strong style={{ color: 'var(--text-main)' }}>{formatIDR(overall.remaining)}</strong> ({overallRemainingPct}%)
                </>
              ) : (
                <span style={{ color: 'var(--color-expense)' }}>
                  Over budget by <strong>{formatIDR(Math.abs(overall.remaining))}</strong>
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="py-2 flex items-center justify-between gap-3">
            <div>
              <div className="text-lg font-bold tabular-nums">
                {formatIDR(data?.totalSpent ?? 0)} spent
              </div>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                No monthly limit set for {formatPeriodLabel(period)} yet.
              </p>
            </div>
            <Button size="sm" onClick={openOverallEditor}>
              Set Limit
            </Button>
          </div>
        )}
      </Card>

      {/* Category Budgets */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold">Category Budgets</h2>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Transfers excluded
          </span>
        </div>

        {loading ? (
          <Card className="flex flex-col gap-3">
            <div className="skeleton-block h-16 w-full" />
            <div className="skeleton-block h-16 w-full" />
          </Card>
        ) : !data || data.categories.length === 0 ? (
          <EmptyState
            icon={<PieChart className="w-5 h-5" />}
            title="No category budgets yet"
            description="Set monthly spending targets for Food & Drinks, Transport, Shopping, or Bills."
            action={
              <Button size="sm" onClick={openAddCategoryBudget}>
                <Plus className="w-4 h-4" /> Add Category Budget
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            {data.categories.map((item) => {
              const cardBorder =
                item.status === 'over' || item.status === 'reached'
                  ? 'var(--color-danger-border)'
                  : item.status === 'approaching'
                    ? 'var(--color-warning-border)'
                    : 'var(--border-subtle)';
              const cardBg =
                item.status === 'over' || item.status === 'reached'
                  ? 'var(--color-danger-bg)'
                  : item.status === 'approaching'
                    ? 'var(--color-warning-bg)'
                    : 'var(--bg-surface)';

              const pctColor =
                item.status === 'over' || item.status === 'reached'
                  ? 'var(--color-expense)'
                  : item.status === 'approaching'
                    ? 'var(--color-warning)'
                    : 'var(--color-income)';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openEditCategoryBudget(item)}
                  className="w-full rounded-2xl border p-4 text-left transition-opacity active:opacity-85"
                  style={{ backgroundColor: cardBg, borderColor: cardBorder }}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <DynamicIcon
                        name={item.categoryIcon}
                        className="w-4 h-4 shrink-0"
                        style={{ color: item.categoryColor || 'var(--accent-primary)' }}
                      />
                      <span className="text-sm font-semibold truncate">{item.categoryName}</span>
                    </div>
                    <span className="text-xs font-semibold tabular-nums" style={{ color: pctColor }}>
                      {item.utilizationPercent}%
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between text-xs tabular-nums mb-2.5">
                    <span>
                      <strong className="text-sm">{formatIDR(item.spent)}</strong>{' '}
                      <span style={{ color: 'var(--text-secondary)' }}>/ {formatIDR(item.amount)}</span>
                    </span>
                    <span style={{ color: item.remaining < 0 ? 'var(--color-expense)' : 'var(--text-muted)' }}>
                      {item.status === 'over'
                        ? `Over by ${formatIDR(Math.abs(item.remaining))}`
                        : item.status === 'reached'
                          ? 'Limit reached'
                          : item.status === 'approaching'
                            ? 'Approaching limit'
                            : `${formatIDR(item.remaining)} left`}
                    </span>
                  </div>

                  <SegmentedProgressBar percent={item.utilizationPercent} status={item.status} />
                </button>
              );
            })}
          </div>
        )}

        <Button variant="secondary" size="lg" className="w-full" onClick={openAddCategoryBudget}>
          <Plus className="w-4 h-4" /> Add Category Budget
        </Button>
      </section>

      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          isOverallMode
            ? 'Monthly Overall Budget'
            : editingBudget
              ? `Edit ${editingBudget.categoryName} Budget`
              : 'Add Category Budget'
        }
        subtitle={`Period: ${formatPeriodLabel(period)}`}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-3.5">
          {!isOverallMode && !editingBudget && (
            <div className="flex flex-col gap-1">
              <label htmlFor="b-cat" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Expense Category
              </label>
              <select
                id="b-cat"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                required
                className="min-h-[46px] px-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="b-amount" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Monthly Limit
            </label>
            <AmountInput
              id="b-amount"
              value={amountDigits}
              onChange={setAmountDigits}
              placeholder="1.500.000"
              large
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            {editingBudget && (
              <Button
                variant="danger"
                onClick={() => void handleDelete(editingBudget.id)}
                disabled={saving}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
            <Button type="submit" size="lg" className="flex-1" disabled={saving}>
              {saving ? 'Saving...' : 'Save Budget'}
            </Button>
          </div>
        </form>
      </ModalSheet>
    </div>
  );
}
