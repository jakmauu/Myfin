import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, PieChart, Plus, Trash2 } from 'lucide-react';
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
  EmptyState,
  Meter,
  ModalSheet,
  MonthControls,
  PageHeader,
  PlanningSubTabs,
} from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';

export function BudgetsPage() {
  const { user, dataVersion, notifyDataChanged } = useAuth();
  const { showToast } = useToast();
  const tz = user?.timezone || 'Asia/Jakarta';
  const currentPeriod = getPeriodInTz(new Date(), tz);

  const [period, setPeriod] = useState(() => currentPeriod);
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
      showToast(err instanceof Error ? err.message : 'Gagal memuat budget', 'error');
    } finally {
      setLoading(false);
    }
  }, [period, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataVersion]);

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
      showToast('Masukkan nominal budget lebih dari Rp0', 'error');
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
      showToast('Budget disimpan.');
      setModalOpen(false);
      notifyDataChanged();
      void loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal menyimpan budget', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(budgetId: string) {
    try {
      await api.deleteBudget(budgetId);
      showToast('Limit budget dihapus.');
      setModalOpen(false);
      notifyDataChanged();
      void loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus budget', 'error');
    }
  }

  const overall = data?.overall;

  return (
    <div className="page-enter">
      <PageHeader title="Budget" subtitle={`Batas pengeluaran · ${formatPeriodLabel(period)}`} />
      <PlanningSubTabs />

      <div className="max-w-xs mb-3">
        <MonthControls
          period={period}
          onPrev={() => setPeriod((p) => getPreviousPeriod(p))}
          onNext={() => setPeriod((p) => getNextPeriod(p))}
        />
      </div>

      {/* Overall Monthly Budget Panel */}
      <section className="mf-panel mb-5">
        <div className="mf-panel-head">
          <div>
            <h2>Budget keseluruhan</h2>
            <small>Transfer antar dompet tidak dihitung sebagai pengeluaran</small>
          </div>
          <Button size="sm" variant="secondary" onClick={openOverallEditor}>
            <Edit3 className="w-3.5 h-3.5" /> Atur limit
          </Button>
        </div>

        {loading ? (
          <div className="skeleton-block h-16 w-full" />
        ) : overall ? (
          <>
            <div className="flex items-baseline gap-2 flex-wrap mb-3">
              <div className="mf-big-stat !m-0">
                <RollingAmount value={overall.spent} />
              </div>
              <span className="text-sm mono" style={{ color: 'var(--muted)' }}>
                / {formatIDR(overall.amount)}
              </span>
            </div>

            <Meter
              value={overall.spent}
              limit={overall.amount}
              label="Penggunaan budget keseluruhan"
            />

            <div className="mf-caption-row">
              <strong
                className={
                  overall.status === 'over' || overall.status === 'reached'
                    ? 'negative'
                    : overall.status === 'approaching'
                      ? 'warn'
                      : 'positive'
                }
              >
                {overall.utilizationPercent}% terpakai
              </strong>
              <span className="mono">
                {overall.remaining >= 0
                  ? `Sisa ${formatIDR(overall.remaining)}`
                  : `Melebihi ${formatIDR(Math.abs(overall.remaining))}`}
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3 flex-wrap py-2">
            <div>
              <div className="text-xl font-bold mono">{formatIDR(data?.totalSpent ?? 0)} terpakai</div>
              <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                Belum ada target keseluruhan untuk {formatPeriodLabel(period)}.
              </p>
            </div>
            <Button size="sm" onClick={openOverallEditor}>
              <Plus className="w-4 h-4" /> Atur limit bulanan
            </Button>
          </div>
        )}
      </section>

      {/* Category Budgets Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3.5">
        <h2 className="text-[17px] font-bold tracking-tight">Budget per kategori</h2>
        <Button onClick={openAddCategoryBudget}>
          <Plus className="w-4 h-4" /> Tambah budget kategori
        </Button>
      </div>

      {loading ? (
        <div className="mf-plan-grid">
          <div className="mf-panel"><div className="skeleton-block h-24 w-full" /></div>
          <div className="mf-panel"><div className="skeleton-block h-24 w-full" /></div>
        </div>
      ) : !data || data.categories.length === 0 ? (
        <div className="mf-panel">
          <EmptyState
            icon={<PieChart className="w-5 h-5" />}
            title="Belum ada budget kategori"
            description="Atur batas bulanan untuk Makanan & Minuman, Transportasi, Belanja, atau Tagihan."
            action={
              <Button onClick={openAddCategoryBudget}>
                <Plus className="w-4 h-4" /> Tambah budget kategori
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mf-plan-grid">
          {data.categories.map((item) => {
            const statusColor =
              item.status === 'over' || item.status === 'reached'
                ? 'negative'
                : item.status === 'approaching'
                  ? 'warn'
                  : 'positive';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openEditCategoryBudget(item)}
                className="mf-panel text-left transition-colors hover:border-[var(--edge)] flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="mf-row-icon !w-10 !h-10"
                      style={{ color: item.categoryColor || 'var(--accent)' }}
                    >
                      <DynamicIcon name={item.categoryIcon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{item.categoryName}</div>
                      <small className="text-xs mono" style={{ color: 'var(--muted)' }}>
                        Limit {formatIDR(item.amount)}
                      </small>
                    </div>
                  </div>
                  <span className={`text-xs font-bold mono ${statusColor}`}>
                    {item.utilizationPercent}%
                  </span>
                </div>

                <Meter
                  value={item.spent}
                  limit={item.amount}
                  label={`Budget ${item.categoryName}`}
                />

                <div className="mf-caption-row !mt-0">
                  <span className="mono font-semibold" style={{ color: 'var(--text)' }}>
                    {formatIDR(item.spent)}
                  </span>
                  <span className={item.remaining < 0 ? 'negative mono' : 'mono'}>
                    {item.status === 'over'
                      ? `Lewat ${formatIDR(Math.abs(item.remaining))}`
                      : item.status === 'reached'
                        ? 'Limit tercapai'
                        : item.status === 'approaching'
                          ? `Mendekati · sisa ${formatIDR(item.remaining)}`
                          : `Sisa ${formatIDR(item.remaining)}`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          isOverallMode
            ? 'Budget keseluruhan bulanan'
            : editingBudget
              ? `Edit budget ${editingBudget.categoryName}`
              : 'Tambah budget kategori'
        }
        subtitle={`Periode ${formatPeriodLabel(period)}`}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-3.5">
          {!isOverallMode && !editingBudget && (
            <div className="flex flex-col gap-1">
              <label htmlFor="b-cat" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Kategori pengeluaran
              </label>
              <select
                id="b-cat"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                required
                className="min-h-[46px] px-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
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
            <label htmlFor="b-amount" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Limit bulanan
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
              {saving ? 'Menyimpan...' : 'Simpan budget'}
            </Button>
          </div>
        </form>
      </ModalSheet>
    </div>
  );
}
