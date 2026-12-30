import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Target, Trash2 } from 'lucide-react';
import type { SavingGoal, SavingGoalsResponse } from '@myfin/shared';
import { formatIDR } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import {
  AmountInput,
  Button,
  ConfirmDialog,
  EmptyState,
  Meter,
  ModalSheet,
  PageHeader,
  PlanningSubTabs,
} from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';

const GOAL_COLORS = ['#b9edc8', '#89c49d', '#7dc7b8', '#f0b2a4', '#e8c688', '#b7b9e6', '#92bde8', '#d2b48c'];

const GOAL_ICONS = [
  { id: 'target', label: 'Target' },
  { id: 'shield', label: 'Dana darurat' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'plane', label: 'Perjalanan' },
  { id: 'wallet', label: 'Dompet' },
  { id: 'banknote', label: 'Uang' },
];

function formatDateId(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function SavingGoalsPage() {
  const { notifyDataChanged } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<SavingGoalsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Create / Edit Goal modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingGoal | null>(null);
  const [name, setName] = useState('');
  const [targetDigits, setTargetDigits] = useState('');
  const [savedDigits, setSavedDigits] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [icon, setIcon] = useState('target');
  const [color, setColor] = useState(GOAL_COLORS[0]);
  const [saving, setSaving] = useState(false);

  // Progress modal
  const [progressGoal, setProgressGoal] = useState<SavingGoal | null>(null);
  const [progressDigits, setProgressDigits] = useState('');
  const [direction, setDirection] = useState<'add' | 'subtract'>('add');
  const [progressNote, setProgressNote] = useState('');
  const [updatingProgress, setUpdatingProgress] = useState(false);

  // Delete confirm
  const [deleteGoal, setDeleteGoal] = useState<SavingGoal | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listGoals();
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat target tabungan', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditingGoal(null);
    setName('');
    setTargetDigits('');
    setSavedDigits('');
    setTargetDate('');
    setIcon('target');
    setColor(GOAL_COLORS[0]);
    setFormOpen(true);
  }

  function openEdit(g: SavingGoal) {
    setEditingGoal(g);
    setName(g.name);
    setTargetDigits(String(g.targetAmount));
    setSavedDigits(String(g.savedAmount));
    setTargetDate(g.targetDate || '');
    setIcon(g.icon || 'target');
    setColor(g.color || GOAL_COLORS[0]);
    setFormOpen(true);
  }

  function openProgress(g: SavingGoal) {
    setProgressGoal(g);
    setProgressDigits('');
    setDirection('add');
    setProgressNote('');
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    const targetAmount = Number.parseInt(targetDigits, 10);
    const savedAmount = savedDigits ? Number.parseInt(savedDigits, 10) : 0;

    if (!name.trim()) {
      showToast('Masukkan nama target.', 'error');
      return;
    }
    if (!Number.isSafeInteger(targetAmount) || targetAmount <= 0) {
      showToast('Nominal target harus lebih dari Rp0.', 'error');
      return;
    }
    if (!Number.isSafeInteger(savedAmount) || savedAmount < 0) {
      showToast('Nominal terkumpul tidak valid.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingGoal) {
        await api.updateGoal(editingGoal.id, {
          name: name.trim(),
          targetAmount,
          savedAmount,
          targetDate: targetDate || null,
          icon,
          color,
        });
        showToast('Target tabungan diperbarui.');
      } else {
        await api.createGoal({
          name: name.trim(),
          targetAmount,
          savedAmount,
          targetDate: targetDate || null,
          icon,
          color,
        });
        showToast('Target tabungan disimpan.');
      }
      setFormOpen(false);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal menyimpan target', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!progressGoal) return;
    const amount = Number.parseInt(progressDigits, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      showToast('Masukkan nominal progres yang valid.', 'error');
      return;
    }

    setUpdatingProgress(true);
    try {
      await api.recordGoalProgress(
        progressGoal.id,
        amount,
        direction,
        progressNote.trim() || undefined
      );
      showToast('Progres target diperbarui.');
      setProgressGoal(null);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal memperbarui progres', 'error');
    } finally {
      setUpdatingProgress(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteGoal) return;
    setDeleting(true);
    try {
      await api.deleteGoal(deleteGoal.id);
      showToast('Target dihapus.');
      setDeleteGoal(null);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus target', 'error');
    } finally {
      setDeleting(false);
    }
  }

  const goals = data?.goals ?? [];

  return (
    <div className="page-enter">
      <PageHeader title="Saving goals" subtitle="Pantau target tabungan pribadi" />
      <PlanningSubTabs />

      {/* Plan Hero */}
      <div className="mf-plan-hero">
        <div className="min-w-0">
          <div className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
            Progress yang dicatat
          </div>
          <div className="mf-big-stat">
            {loading ? (
              <span className="inline-block skeleton-block h-8 w-40 align-middle" />
            ) : (
              <RollingAmount value={data?.totalSaved ?? 0} />
            )}
          </div>
          <small className="text-xs" style={{ color: 'var(--muted)' }}>
            Target gabungan {formatIDR(data?.totalTarget ?? 0)}
          </small>
        </div>
        <div className="mf-logo">
          <Target className="w-5 h-5" />
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <h2 className="text-[17px] font-bold tracking-tight">
          {goals.length} target tabungan
        </h2>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" /> Tambah target
        </Button>
      </div>

      {/* Goals Grid */}
      {loading ? (
        <div className="mf-plan-grid">
          <div className="mf-panel"><div className="skeleton-block h-40 w-full" /></div>
          <div className="mf-panel"><div className="skeleton-block h-40 w-full" /></div>
        </div>
      ) : goals.length === 0 ? (
        <div className="mf-panel">
          <EmptyState
            icon={<Target className="w-5 h-5" />}
            title="Belum ada target tabungan"
            description="Catat target dana darurat, gadget, atau liburan tanpa memengaruhi saldo dompet."
            action={
              <Button onClick={openCreate}>
                <Plus className="w-4 h-4" /> Tambah target
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mf-plan-grid">
          {goals.map((g) => {
            const isComplete = g.savedAmount >= g.targetAmount;
            return (
              <section key={g.id} className="mf-panel flex flex-col gap-3.5">
                <div className="flex items-center gap-3">
                  <div className="mf-row-icon" style={{ color: g.color || 'var(--accent)' }}>
                    <DynamicIcon name={g.icon || 'target'} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold truncate">{g.name}</h3>
                    <small className="text-xs block" style={{ color: 'var(--muted)' }}>
                      {isComplete
                        ? 'Target tercapai'
                        : g.targetDate
                          ? `Target ${formatDateId(g.targetDate)}`
                          : 'Tanpa tanggal target'}
                    </small>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(g)}
                    aria-label={`Edit target ${g.name}`}
                    className="mf-icon-btn !w-10 !min-h-[40px]"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-end justify-between gap-2.5 flex-wrap">
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Terkumpul
                    </div>
                    <div className="text-[24px] font-bold leading-tight mono mt-0.5">
                      <RollingAmount value={g.savedAmount} />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Target
                    </div>
                    <b className="text-sm mono">{formatIDR(g.targetAmount)}</b>
                  </div>
                </div>

                <Meter
                  value={g.savedAmount}
                  limit={g.targetAmount}
                  color={g.color || 'var(--accent)'}
                  label={`Progress ${g.name}`}
                />

                <div className="mf-caption-row !mt-0">
                  <strong className="positive mono">{g.progressPercent}%</strong>
                  <span className="mono">
                    {isComplete ? 'Selesai' : `Sisa ${formatIDR(g.remainingAmount)}`}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button className="flex-1" onClick={() => openProgress(g)}>
                    <Plus className="w-4 h-4" /> Catat progres
                  </Button>
                  <button
                    type="button"
                    onClick={() => setDeleteGoal(g)}
                    aria-label={`Hapus target ${g.name}`}
                    className="mf-icon-btn"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <p
        className="text-xs leading-relaxed mt-5 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--well)',
          borderColor: 'var(--line)',
          color: 'var(--muted)',
        }}
      >
        Progress disimpan sebagai catatan target tersendiri. Tidak otomatis memindahkan saldo dompet
        atau dianggap pengeluaran.
      </p>

      {/* Create / Edit Goal Modal */}
      <ModalSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingGoal ? 'Edit target' : 'Target tabungan baru'}
        subtitle="Catat target dan progres tanpa mengubah saldo dompet."
      >
        <form onSubmit={handleSaveGoal} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="g-name" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Nama target
            </label>
            <input
              id="g-name"
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Dana darurat, Laptop baru"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="g-target" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Nominal target
            </label>
            <AmountInput
              id="g-target"
              value={targetDigits}
              onChange={setTargetDigits}
              placeholder="10.000.000"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="g-saved" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Sudah terkumpul
            </label>
            <AmountInput
              id="g-saved"
              value={savedDigits}
              onChange={setSavedDigits}
              placeholder="0"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="g-date" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Tanggal target (opsional)
              </label>
              <input
                id="g-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="g-icon" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Ikon
              </label>
              <select
                id="g-icon"
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                {GOAL_ICONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Warna target
            </span>
            <div className="flex flex-wrap gap-2">
              {GOAL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Warna ${c}`}
                  className="w-8 h-8 rounded-full border-2 transition-transform"
                  style={{
                    backgroundColor: c,
                    borderColor: color === c ? 'var(--text)' : 'transparent',
                    transform: color === c ? 'scale(1.1)' : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          <Button type="submit" size="lg" className="mt-1" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan target'}
          </Button>
        </form>
      </ModalSheet>

      {/* Record Progress Modal */}
      <ModalSheet
        open={Boolean(progressGoal)}
        onClose={() => setProgressGoal(null)}
        title="Catat progres"
        subtitle={progressGoal?.name}
      >
        {progressGoal && (
          <form onSubmit={handleSaveProgress} className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="gp-amount" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Nominal progres
              </label>
              <AmountInput
                id="gp-amount"
                value={progressDigits}
                onChange={setProgressDigits}
                placeholder="500.000"
                large
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="gp-dir" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Jenis perubahan
              </label>
              <select
                id="gp-dir"
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'add' | 'subtract')}
                className="min-h-[46px] px-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                <option value="add">Tambah progres</option>
                <option value="subtract">Kurangi progres</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="gp-note" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Catatan (opsional)
              </label>
              <input
                id="gp-note"
                type="text"
                maxLength={160}
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="Mis. Sisihkan dari bonus"
                className="min-h-[44px] px-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>

            <div
              className="rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: 'var(--well)',
                borderColor: 'var(--line)',
                color: 'var(--muted)',
              }}
            >
              Progres saat ini: <strong className="mono">{formatIDR(progressGoal.savedAmount)}</strong>.
              Ini hanya catatan target dan tidak memotong saldo dompet.
            </div>

            <Button type="submit" size="lg" disabled={updatingProgress}>
              {updatingProgress ? 'Menyimpan...' : 'Simpan progres'}
            </Button>
          </form>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteGoal)}
        onClose={() => setDeleteGoal(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Hapus target?"
        message={`Hapus "${deleteGoal?.name}"? Ini hanya menghapus catatan target tabungan, bukan transaksi dompet.`}
        confirmLabel="Hapus"
        destructive
        loading={deleting}
      />
    </div>
  );
}
