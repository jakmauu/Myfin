import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ArrowLeft, Edit3, Plus, RotateCcw } from 'lucide-react';
import type { Category } from '@myfin/shared';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { Button, Card, ModalSheet } from '../components/ui';
import { DynamicIcon, ICON_OPTIONS } from '../components/Icon';

const COLOR_SWATCHES = [
  '#A5E9B5',
  '#B9EDC8',
  '#7EC8A2',
  '#58836A',
  '#88C0B0',
  '#F0B2A4',
  '#E8C688',
  '#9EC5B0',
  '#C5E1C5',
  '#6C8476',
];

export function CategoriesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'expense' | 'income'>('expense');
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState('#A5E9B5');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.listCategories(true);
      setCategories(res.categories);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load categories', 'error');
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
    setColor('#A5E9B5');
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
        showToast('Category updated');
      } else {
        await api.createCategory({ name: name.trim(), transactionType: tab, icon, color });
        showToast('Category created');
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive(cat: Category) {
    try {
      await api.updateCategory(cat.id, { isArchived: !cat.isArchived });
      showToast(cat.isArchived ? 'Category restored' : 'Category archived (history preserved)');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  const filtered = categories.filter((c) => c.transactionType === tab);
  const active = filtered.filter((c) => !c.isArchived);
  const archived = filtered.filter((c) => c.isArchived);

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
            <h1 className="text-xl font-bold tracking-tight">Categories</h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Archiving preserves historical records
            </p>
          </div>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="w-4 h-4" /> New
        </Button>
      </header>

      <div
        className="grid grid-cols-2 gap-1 p-1 rounded-2xl border"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        {(['expense', 'income'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className="min-h-[40px] rounded-xl text-sm font-semibold capitalize"
            style={{
              backgroundColor: tab === t ? 'var(--bg-card)' : 'transparent',
              color: tab === t ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            {t} Categories
          </button>
        ))}
      </div>

      {loading ? (
        <Card className="flex flex-col gap-2.5">
          <div className="skeleton-block h-12 w-full" />
          <div className="skeleton-block h-12 w-full" />
        </Card>
      ) : (
        <Card className="py-1.5">
          <div className="divide-y divide-[var(--border-subtle)]">
            {active.map((cat) => (
              <div key={cat.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-card)', color: cat.color }}
                  >
                    <DynamicIcon name={cat.icon} className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-medium truncate">{cat.name}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleArchive(cat)}
                    aria-label={`Archive ${cat.name}`}
                    className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Archive className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {archived.length > 0 && (
        <Card className="py-1.5 opacity-80">
          <p className="text-xs font-medium py-2" style={{ color: 'var(--text-muted)' }}>
            Archived ({archived.length})
          </p>
          <div className="divide-y divide-[var(--border-subtle)]">
            {archived.map((cat) => (
              <div key={cat.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <DynamicIcon name={cat.icon} className="w-4 h-4" style={{ color: cat.color }} />
                  <span className="text-sm">{cat.name}</span>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void handleToggleArchive(cat)}>
                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Category' : `New ${tab === 'expense' ? 'Expense' : 'Income'} Category`}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="cat-name" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Name
            </label>
            <input
              id="cat-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Coffee, Utilities"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Color</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Select color ${swatch}`}
                  className="w-8 h-8 rounded-full border-2"
                  style={{
                    backgroundColor: swatch,
                    borderColor: color === swatch ? 'var(--text-main)' : 'transparent',
                  }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Icon</span>
            <div className="grid grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1">
              {ICON_OPTIONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  aria-label={`Select icon ${ic}`}
                  className="h-10 rounded-xl border flex items-center justify-center"
                  style={{
                    backgroundColor: icon === ic ? 'var(--bg-card)' : 'var(--bg-input)',
                    borderColor: icon === ic ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color: icon === ic ? color : 'var(--text-secondary)',
                  }}
                >
                  <DynamicIcon name={ic} className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>

          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Saving...' : 'Save Category'}
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
