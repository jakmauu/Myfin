import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, Edit3, Plus, Trash2 } from 'lucide-react';
import type {
  BillFrequency,
  Category,
  ScheduledBill,
  ScheduledBillsResponse,
  Wallet,
} from '@myfin/shared';
import { formatIDR, getDateKeyInTz } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import {
  AmountInput,
  Button,
  ConfirmDialog,
  EmptyState,
  ModalSheet,
  PageHeader,
  PlanningSubTabs,
} from '../components/ui';
import { DynamicIcon } from '../components/Icon';
import { RollingAmount } from '../components/RollingAmount';

const FREQUENCY_LABEL: Record<BillFrequency, string> = {
  once: 'Sekali',
  weekly: 'Mingguan',
  monthly: 'Bulanan',
};

const BILL_ICONS = [
  { id: 'bell', label: 'Tagihan' },
  { id: 'wifi', label: 'Internet' },
  { id: 'music', label: 'Musik' },
  { id: 'cloud', label: 'Cloud' },
  { id: 'bolt', label: 'Listrik' },
  { id: 'smartphone', label: 'Ponsel' },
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

function makeKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `bill-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function UpcomingBillsPage() {
  const { user, notifyDataChanged } = useAuth();
  const { showToast } = useToast();
  const tz = user?.timezone || 'Asia/Jakarta';
  const todayKey = getDateKeyInTz(new Date(), tz);

  const [data, setData] = useState<ScheduledBillsResponse | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  // Create/Edit Bill modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<ScheduledBill | null>(null);
  const [name, setName] = useState('');
  const [amountDigits, setAmountDigits] = useState('');
  const [dueDate, setDueDate] = useState(todayKey);
  const [frequency, setFrequency] = useState<BillFrequency>('monthly');
  const [walletId, setWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [icon, setIcon] = useState('bell');
  const [saving, setSaving] = useState(false);

  // Confirm Payment modal
  const [payBill, setPayBill] = useState<ScheduledBill | null>(null);
  const [payAmountDigits, setPayAmountDigits] = useState('');
  const [payWalletId, setPayWalletId] = useState('');
  const [payDate, setPayDate] = useState(todayKey);
  const [paying, setPaying] = useState(false);
  const payKeyRef = useRef<string>(makeKey());

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ScheduledBill | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, wRes, cRes] = await Promise.all([
        api.listBills(),
        api.listWallets(false),
        api.listCategories(false, 'expense'),
      ]);
      setData(bRes);
      setWallets(wRes.wallets);
      setCategories(cRes.categories);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat jadwal tagihan', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditingBill(null);
    setName('');
    setAmountDigits('');
    setDueDate(todayKey);
    setFrequency('monthly');
    setWalletId(
      (user?.defaultWalletId && wallets.some((w) => w.id === user.defaultWalletId)
        ? user.defaultWalletId
        : wallets[0]?.id) || ''
    );
    const defaultCat =
      categories.find((c) => c.name.toLowerCase().includes('bill'))?.id ||
      categories[0]?.id ||
      '';
    setCategoryId(defaultCat);
    setIcon('bell');
    setFormOpen(true);
  }

  function openEdit(b: ScheduledBill) {
    setEditingBill(b);
    setName(b.name);
    setAmountDigits(String(b.amount));
    setDueDate(b.anchorDueDate);
    setFrequency(b.frequency);
    setWalletId(b.walletId);
    setCategoryId(b.categoryId);
    setIcon(b.icon || 'bell');
    setFormOpen(true);
  }

  function openPay(b: ScheduledBill) {
    if (!b.nextDueDate) return;
    payKeyRef.current = makeKey();
    setPayBill(b);
    setPayAmountDigits(String(b.amount));
    setPayWalletId(b.walletId || wallets[0]?.id || '');
    setPayDate(todayKey);
  }

  async function handleSaveBill(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number.parseInt(amountDigits, 10);
    if (!name.trim()) {
      showToast('Masukkan nama tagihan.', 'error');
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      showToast('Nominal tagihan harus lebih dari Rp0.', 'error');
      return;
    }
    if (!walletId || !categoryId) {
      showToast('Pilih dompet dan kategori pengeluaran.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingBill) {
        const hasPayments = editingBill.payments.length > 0;
        await api.updateBill(editingBill.id, {
          name: name.trim(),
          amount,
          ...(hasPayments ? {} : { dueDate, frequency }),
          walletId,
          categoryId,
          icon,
        });
        showToast('Jadwal tagihan diperbarui.');
      } else {
        await api.createBill({
          name: name.trim(),
          amount,
          dueDate,
          frequency,
          walletId,
          categoryId,
          icon,
        });
        showToast('Jadwal tagihan disimpan.');
      }
      setFormOpen(false);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal menyimpan jadwal', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payBill || !payBill.nextDueDate) return;
    const amount = Number.parseInt(payAmountDigits, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      showToast('Masukkan nominal pembayaran yang valid.', 'error');
      return;
    }
    if (!payWalletId) {
      showToast('Pilih dompet pembayaran.', 'error');
      return;
    }

    setPaying(true);
    try {
      await api.payBill(payBill.id, {
        dueDate: payBill.nextDueDate,
        amount,
        walletId: payWalletId,
        paidDate: payDate,
        idempotencyKey: payKeyRef.current,
      });
      showToast(`Pembayaran ${formatIDR(amount)} dicatat sebagai pengeluaran.`);
      setPayBill(null);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal mencatat pembayaran', 'error');
    } finally {
      setPaying(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteBill(deleteTarget.id);
      showToast('Jadwal tagihan dihapus.');
      setDeleteTarget(null);
      setFormOpen(false);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus jadwal', 'error');
    } finally {
      setDeleting(false);
    }
  }

  const bills = data?.bills ?? [];
  const dueSoon = bills.filter(
    (b) => b.status === 'overdue' || b.status === 'due_today' || b.status === 'due_soon'
  );
  const later = bills.filter((b) => b.status === 'scheduled');
  const completed = bills.filter((b) => b.status === 'paid');
  const totalScheduledAmount = bills
    .filter((b) => b.status !== 'paid')
    .reduce((sum, b) => sum + b.amount, 0);

  function renderStatusBadge(b: ScheduledBill) {
    if (b.status === 'paid') {
      return (
        <span
          className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mt-1 border"
          style={{
            color: 'var(--income)',
            borderColor: 'var(--line)',
            backgroundColor: 'var(--well)',
          }}
        >
          Lunas
        </span>
      );
    }
    if (b.status === 'overdue') {
      return (
        <span
          className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mt-1 border"
          style={{
            color: 'var(--expense)',
            borderColor: 'var(--color-danger-border)',
            backgroundColor: 'var(--color-danger-bg)',
          }}
        >
          Lewat jatuh tempo
        </span>
      );
    }
    if (b.status === 'due_today') {
      return (
        <span
          className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mt-1 border"
          style={{
            color: 'var(--warning)',
            borderColor: 'var(--color-warning-border)',
            backgroundColor: 'var(--color-warning-bg)',
          }}
        >
          Jatuh tempo hari ini
        </span>
      );
    }
    return (
      <span
        className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mt-1 border"
        style={{
          color: 'var(--muted)',
          borderColor: 'var(--line)',
          backgroundColor: 'var(--well)',
        }}
      >
        Terjadwal
      </span>
    );
  }

  function renderSection(title: string, items: ScheduledBill[]) {
    if (items.length === 0) return null;
    return (
      <div className="mt-5">
        <h2 className="text-[15px] font-bold tracking-tight mb-2.5">
          {title}
        </h2>
        <div className="flex flex-col gap-2.5">
          {items.map((b) => {
            const lastPayment = b.payments[b.payments.length - 1];
            const dateText = b.nextDueDate
              ? formatDateId(b.nextDueDate)
              : lastPayment
                ? formatDateId(lastPayment.paidDate)
                : formatDateId(b.anchorDueDate);

            return (
              <div
                key={b.id}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 rounded-[17px] border p-3.5"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <div className="mf-row-icon">
                  <DynamicIcon name={b.icon || 'bell'} className="w-5 h-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{b.name}</div>
                  <div className="text-xs truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                    {FREQUENCY_LABEL[b.frequency]} · {dateText}
                  </div>
                  {renderStatusBadge(b)}
                </div>

                <div className="flex items-center gap-1.5 ml-auto shrink-0">
                  <div className="text-sm font-bold mono mr-1">{formatIDR(b.amount)}</div>
                  {b.status !== 'paid' && (
                    <Button size="sm" className="!px-3 !min-h-[38px]" onClick={() => openPay(b)}>
                      Bayar
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    aria-label={`Edit tagihan ${b.name}`}
                    className="mf-icon-btn !w-9 !min-h-[38px]"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter">
      <PageHeader title="Upcoming bills" subtitle="Pantau tagihan dan langganan" />
      <PlanningSubTabs />

      {/* Plan Hero */}
      <div className="mf-plan-hero">
        <div className="min-w-0">
          <div className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
            Jatuh tempo ≤ 7 hari (termasuk tertunggak)
          </div>
          <div className="mf-big-stat">
            {loading ? (
              <span className="inline-block skeleton-block h-8 w-40 align-middle" />
            ) : (
              <RollingAmount value={data?.dueWithin7DaysTotal ?? 0} />
            )}
          </div>
          <small className="text-xs" style={{ color: 'var(--muted)' }}>
            {dueSoon.length} tagihan belum dibayar · total terjadwal{' '}
            {formatIDR(totalScheduledAmount)}
          </small>
        </div>
        <div className="mf-logo">
          <Bell className="w-5 h-5" />
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-[17px] font-bold tracking-tight">Jadwal pembayaran</h2>
        <Button onClick={openCreate} disabled={wallets.length === 0 || categories.length === 0}>
          <Plus className="w-4 h-4" /> Tambah tagihan
        </Button>
      </div>

      {loading ? (
        <div className="mf-panel mt-3">
          <div className="skeleton-block h-20 w-full mb-2.5" />
          <div className="skeleton-block h-20 w-full" />
        </div>
      ) : bills.length === 0 ? (
        <div className="mf-panel mt-3">
          <EmptyState
            icon={<Bell className="w-5 h-5" />}
            title="Belum ada jadwal tagihan"
            description="Tambahkan internet, listrik, kos, atau langganan rutin agar tidak terlewat."
            action={
              wallets.length > 0 ? (
                <Button onClick={openCreate}>
                  <Plus className="w-4 h-4" /> Tambah tagihan
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {renderSection('Mendatang & tertunggak', dueSoon)}
          {renderSection('Setelah 7 hari', later)}
          {renderSection('Selesai', completed)}
        </>
      )}

      <div
        className="text-xs leading-relaxed mt-5 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--well)',
          borderColor: 'var(--line)',
          color: 'var(--muted)',
        }}
      >
        <strong style={{ color: 'var(--text)' }}>Tagihan belum dibayar bukan transaksi.</strong>{' '}
        Tekan <strong>Bayar</strong> dan konfirmasi untuk mencatat pengeluaran aktual. Jadwal
        berulang otomatis maju setelah pencatatan berhasil.
      </div>

      {/* Create / Edit Bill Modal */}
      <ModalSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingBill ? 'Edit tagihan' : 'Tambah tagihan'}
        subtitle="Atur jadwal pembayaran yang belum terjadi."
      >
        <form onSubmit={handleSaveBill} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="b-name" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Nama tagihan
            </label>
            <input
              id="b-name"
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Internet rumah, Spotify"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="b-amt" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Nominal
            </label>
            <AmountInput
              id="b-amt"
              value={amountDigits}
              onChange={setAmountDigits}
              placeholder="350.000"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="b-due" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                {editingBill?.payments.length ? 'Tanggal awal jadwal' : 'Tanggal jatuh tempo'}
              </label>
              <input
                id="b-due"
                type="date"
                required
                disabled={Boolean(editingBill?.payments.length)}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border disabled:opacity-60"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="b-freq" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Pengulangan
              </label>
              <select
                id="b-freq"
                disabled={Boolean(editingBill?.payments.length)}
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as BillFrequency)}
                className="min-h-[46px] px-3 rounded-xl border disabled:opacity-60"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                <option value="once">Sekali</option>
                <option value="weekly">Mingguan</option>
                <option value="monthly">Bulanan</option>
              </select>
            </div>
          </div>

          {Boolean(editingBill?.payments.length) && (
            <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
              Jadwal yang sudah memiliki pembayaran tidak bisa mengubah tanggal awal atau pengulangan.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="b-wal" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Dompet pembayaran
              </label>
              <select
                id="b-wal"
                required
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="b-cat" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Kategori
              </label>
              <select
                id="b-cat"
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="min-h-[46px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="b-icon" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Ikon
            </label>
            <select
              id="b-icon"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              className="min-h-[46px] px-3 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            >
              {BILL_ICONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan tagihan'}
          </Button>

          {editingBill && (
            <Button
              variant="danger"
              onClick={() => setDeleteTarget(editingBill)}
              disabled={saving}
            >
              <Trash2 className="w-4 h-4" /> Hapus jadwal
            </Button>
          )}
        </form>
      </ModalSheet>

      {/* Confirm Bill Payment Modal */}
      <ModalSheet
        open={Boolean(payBill)}
        onClose={() => setPayBill(null)}
        title="Konfirmasi bayar"
        subtitle={
          payBill?.nextDueDate
            ? `${payBill.name} · jatuh tempo ${formatDateId(payBill.nextDueDate)}`
            : undefined
        }
      >
        {payBill && (
          <form onSubmit={handleConfirmPay} className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="bp-amt" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Nominal dibayar
              </label>
              <AmountInput
                id="bp-amt"
                value={payAmountDigits}
                onChange={setPayAmountDigits}
                placeholder="350.000"
                large
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="bp-wal" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Dompet pembayaran
              </label>
              <select
                id="bp-wal"
                required
                value={payWalletId}
                onChange={(e) => setPayWalletId(e.target.value)}
                className="min-h-[46px] px-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatIDR(w.currentBalance)})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="bp-date" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Tanggal pembayaran
              </label>
              <input
                id="bp-date"
                type="date"
                required
                max={todayKey}
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="min-h-[46px] px-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
              />
            </div>

            <div
              className="rounded-xl border p-3 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--well)',
                borderColor: 'var(--line)',
                color: 'var(--muted)',
              }}
            >
              Pembayaran membuat <strong>satu transaksi pengeluaran</strong> pada dompet terpilih.
              Jadwal berikutnya akan otomatis maju setelah transaksi tersimpan.
            </div>

            <Button type="submit" size="lg" disabled={paying}>
              <Check className="w-4 h-4" />
              {paying ? 'Mencatat...' : 'Catat pembayaran'}
            </Button>
          </form>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Hapus jadwal?"
        message={`Hapus jadwal "${deleteTarget?.name}"? Transaksi pembayaran yang sudah tercatat sebelumnya tetap tersimpan.`}
        confirmLabel="Hapus"
        destructive
        loading={deleting}
      />
    </div>
  );
}
