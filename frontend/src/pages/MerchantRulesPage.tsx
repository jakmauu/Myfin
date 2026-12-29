import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Search, Trash2 } from 'lucide-react';
import type { Category, MatchType, MerchantRule } from '@myfin/shared';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { Button, Card, ModalSheet } from '../components/ui';

export function MerchantRulesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [rules, setRules] = useState<MerchantRule[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [pattern, setPattern] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [matchType, setMatchType] = useState<MatchType>('keyword');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rRes, cRes] = await Promise.all([api.listMerchantRules(), api.listCategories(false)]);
      setRules(rRes.rules);
      setCategories(cRes.categories);
      if (!categoryId && cRes.categories[0]) {
        setCategoryId(cRes.categories[0].id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load rules', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, categoryId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!pattern.trim() || !categoryId) return;
    setSaving(true);
    try {
      await api.createMerchantRule({
        merchantPattern: pattern.trim(),
        categoryId,
        matchType,
      });
      showToast('Categorization rule saved');
      setModalOpen(false);
      setPattern('');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save rule', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await api.deleteMerchantRule(id);
      showToast('Rule deleted');
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  const filtered = rules.filter(
    (r) =>
      !search.trim() ||
      r.merchantPattern.toLowerCase().includes(search.toLowerCase()) ||
      (r.categoryName || '').toLowerCase().includes(search.toLowerCase())
  );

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
            <h1 className="text-xl font-bold tracking-tight">Merchant Rules</h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Deterministic auto-categorization ({rules.length} rules)
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" /> Add
        </Button>
      </header>

      <div
        className="flex items-center gap-2 px-3.5 rounded-2xl border min-h-[44px]"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <Search className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search merchant pattern or category..."
          className="w-full bg-transparent border-0 outline-none text-sm"
        />
      </div>

      {loading ? (
        <Card className="flex flex-col gap-2">
          <div className="skeleton-block h-11 w-full" />
          <div className="skeleton-block h-11 w-full" />
        </Card>
      ) : (
        <Card className="py-1">
          <div className="divide-y divide-[var(--border-subtle)]">
            {filtered.map((rule) => (
              <div key={rule.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">
                    {rule.merchantPattern}{' '}
                    <span className="font-normal" style={{ color: 'var(--text-secondary)' }}>
                      → {rule.categoryName}
                    </span>
                  </div>
                  <div className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    {rule.matchType} match
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(rule.id)}
                  aria-label={`Delete rule ${rule.merchantPattern}`}
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ModalSheet open={modalOpen} onClose={() => setModalOpen(false)} title="Add Categorization Rule">
        <form onSubmit={handleAdd} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="mr-pattern" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Merchant Name or Keyword
            </label>
            <input
              id="mr-pattern"
              type="text"
              required
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="e.g. Kopi Kenangan, PLN, GrabBike"
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="mr-cat" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Target Category
            </label>
            <select
              id="mr-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.transactionType})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="mr-type" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Match Priority
            </label>
            <select
              id="mr-type"
              value={matchType}
              onChange={(e) => setMatchType(e.target.value as MatchType)}
              className="min-h-[46px] px-3.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
            >
              <option value="confirmed">Confirmed merchant (highest priority)</option>
              <option value="exact">Exact merchant match</option>
              <option value="keyword">Keyword contains match</option>
            </select>
          </div>

          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Saving...' : 'Save Rule'}
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
