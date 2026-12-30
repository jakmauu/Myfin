import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Edit3, Plus, RotateCcw } from 'lucide-react';
import type { Category } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { Button, ModalSheet, PageHeader } from '../components/ui';
import { DynamicIcon, ICON_OPTIONS } from '../components/Icon';

const COLOR_SWATCHES = [
  '#b9edc8',
  '#89c49d',
  '#7dc7b8',
  '#58836a',
  '#f0b2a4',
  '#e8c688',
  '#b7b9e6',
  '#92bde8',
  '#c5e1c5',
  '#6c8476',
];

export function CategoriesPage() {
  const { notifyDataChanged } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'expense' | 'income'>('expense');
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState('#b9edc8');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.listCategories(true);
      setCategories(res.categories);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat kategori', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setName('');
    setIcon('tag');
    setColor('#b9edc8');
    setModalOpen(true);
  }

  function openEdit(cat: Category) {
    setEditing(cat);
    setName(cat.name);
    setIcon(cat.icon);
    setColor(cat.color);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await api.updateCategory(editing.id, { name: name.trim(), icon, color });
        showToast('Kategori diperbarui.');
      } else {
        await api.createCategory({ name: name.trim(), transactionType: tab, icon, color });
        showToast('Kategori dibuat.');
      }
      setModalOpen(false);
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Gagal menyimpan kategori', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive(cat: Category) {
    try {
      await api.updateCategory(cat.id, { isArchived: !cat.isArchived });
      showToast(cat.isArchived ? 'Kategori dipulihkan.' : 'Kategori diarsipkan (riwayat tetap aman).');
      notifyDataChanged();
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui', 'error');
    }
  }

  const filtered = categories.filter((c) => c.transactionType === tab);
  const active = filtered.filter((c) => !c.isArchived);
  const archived = filtered.filter((c) => c.isArchived);

  return (
    <div className="page-enter">
      <PageHeader
        title="Kategori"
        subtitle="Arsip kategori tidak menghapus riwayat transaksi"
      />

      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <div className="mf-seg flex-1 max-w-xs" role="group" aria-label="Jenis kategori">
          <button
            type="button"
            onClick={() => setTab('expense')}
            className={tab === 'expense' ? 'active' : ''}
          >
            Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => setTab('income')}
            className={tab === 'income' ? 'active' : ''}
          >
            Pemasukan
          </button>
        </div>

        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" /> Kategori baru
        </Button>
      </div>

      {loading ? (
        <section className="mf-panel flex flex-col gap-2.5">
          <div className="skeleton-block h-12 w-full" />
          <div className="skeleton-block h-12 w-full" />
        </section>
      ) : (
        <section className="mf-panel">
          <div className="mf-panel-head">
            <h2>{tab === 'expense' ? 'Kategori pengeluaran' : 'Kategori pemasukan'}</h2>
            <small>{active.length} aktif</small>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            {active.map((cat) => (
              <div key={cat.id} className="mf-row !cursor-default">
                <div className="mf-row-icon" style={{ color: cat.color || 'var(--accent)' }}>
                  <DynamicIcon name={cat.icon} className="w-4 h-4" />
                </div>
                <div className="mf-row-body">
                  <div className="mf-row-title">{cat.name}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    className="mf-icon-btn !w-9 !min-h-[38px]"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleArchive(cat)}
                    aria-label={`Arsipkan ${cat.name}`}
                    className="mf-icon-btn !w-9 !min-h-[38px]"
                  >
                    <Archive className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {archived.length > 0 && (
        <section className="mf-panel mt-4 opacity-85">
          <div className="mf-panel-head">
            <h2>Diarsipkan ({archived.length})</h2>
          </div>
          <div>
            {archived.map((cat) => (
              <div key={cat.id} className="mf-row !cursor-default">
                <div className="mf-row-icon" style={{ color: cat.color || 'var(--muted)' }}>
                  <DynamicIcon name={cat.icon} className="w-4 h-4" />
                </div>
                <div className="mf-row-body">
                  <div className="mf-row-title">{cat.name}</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void handleToggleArchive(cat)}>
                  <RotateCcw className="w-3.5 h-3.5" /> Pulihkan
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit kategori' : `Kategori ${tab === 'expense' ? 'pengeluaran' : 'pemasukan'} baru`}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="cat-name" className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Nama kategori
            </label>
            <input
              id="cat-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Kopi, Utilitas"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--well)', borderColor: 'var(--line)' }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>Warna</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Pilih warna ${swatch}`}
                  className="w-8 h-8 rounded-full border-2 transition-transform"
                  style={{
                    backgroundColor: swatch,
                    borderColor: color === swatch ? 'var(--text)' : 'transparent',
                    transform: color === swatch ? 'scale(1.1)' : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>Ikon</span>
            <div className="grid grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1">
              {ICON_OPTIONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  aria-label={`Pilih ikon ${ic}`}
                  className="h-10 rounded-xl border flex items-center justify-center"
                  style={{
                    backgroundColor: icon === ic ? 'var(--surface2)' : 'var(--well)',
                    borderColor: icon === ic ? 'var(--accent)' : 'var(--line)',
                    color: icon === ic ? color : 'var(--muted)',
                  }}
                >
                  <DynamicIcon name={ic} className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>

          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan kategori'}
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
