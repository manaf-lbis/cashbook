'use client';

import React, { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, X, Trash2, Building2, Wallet, Banknote, Layers } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatINR } from '@/lib/format';
import { useToast, useConfirm } from '@/components/providers/Providers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export type SplitCategory = 'BANK' | 'WALLET' | 'HAND' | 'OTHER';

export interface SplitRow {
  id: string;
  category: SplitCategory;
  label: string;
  amount: string;
}

interface PresetItem {
  _id: string;
  category: SplitCategory;
  label: string;
}

export const SPLIT_CATEGORY_META: Record<
  SplitCategory,
  { title: string; badge: 'info' | 'warning' | 'success' | 'neutral'; icon: React.ReactNode }
> = {
  BANK: { title: 'Bank', badge: 'info', icon: <Building2 className="h-3.5 w-3.5" /> },
  WALLET: { title: 'Wallet', badge: 'warning', icon: <Wallet className="h-3.5 w-3.5" /> },
  HAND: { title: 'In Hand', badge: 'success', icon: <Banknote className="h-3.5 w-3.5" /> },
  OTHER: { title: 'Other', badge: 'neutral', icon: <Layers className="h-3.5 w-3.5" /> },
};

interface SplitUpEditorProps {
  rows: SplitRow[];
  onChange: React.Dispatch<React.SetStateAction<SplitRow[]>>;
  totalLabel: string;
}

export function SplitUpEditor({ rows, onChange, totalLabel }: SplitUpEditorProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const confirmDialog = useConfirm();
  const amountInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [addingPreset, setAddingPreset] = useState(false);
  const [newCategory, setNewCategory] = useState<SplitCategory>('BANK');
  const [newLabel, setNewLabel] = useState('');

  const { data: presets = [] } = useQuery({
    queryKey: ['reconciliation', 'presets'],
    queryFn: () => apiClient.get<PresetItem[]>('/api/v1/reconciliation/presets'),
  });

  const createPresetMutation = useMutation({
    mutationFn: (payload: { category: SplitCategory; label: string }) =>
      apiClient.post<PresetItem>('/api/v1/reconciliation/presets', payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['reconciliation', 'presets'] });
      showToast(`"${created.label}" added to Quick-Add for all days`);
      setNewLabel('');
      setAddingPreset(false);
      handleQuickAdd(created.category, created.label);
    },
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'Failed to add quick field', 'error'),
  });

  const deletePresetMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/v1/reconciliation/presets?id=${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reconciliation', 'presets'] });
    },
  });

  const handleQuickAdd = (category: SplitCategory, label: string) => {
    const existing = rows.find(
      (r) => r.category === category && r.label.toLowerCase() === label.toLowerCase()
    );
    if (existing) {
      const input = amountInputRefs.current[existing.id];
      input?.focus();
      input?.select();
      return;
    }
    const newId = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChange((prev) => [...prev, { id: newId, category, label, amount: '' }]);
    setTimeout(() => {
      const input = amountInputRefs.current[newId];
      input?.focus();
      input?.select();
    }, 30);
  };

  const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const breakdown = rows.reduce(
    (acc, r) => {
      const v = Number(r.amount) || 0;
      if (r.category === 'BANK') acc.bank += v;
      else if (r.category === 'WALLET') acc.wallet += v;
      else if (r.category === 'HAND') acc.hand += v;
      else acc.other += v;
      return acc;
    },
    { bank: 0, wallet: 0, hand: 0, other: 0 }
  );

  return (
    <div className="space-y-4">
      {/* Persistent Quick-Add Menu (No hardcoded defaults, + icon to add for all days) */}
      <div className="rounded-2xl bg-canvas p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Quick-Add Cash Fields (Saved for all days)
          </p>
          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={() => setAddingPreset((v) => !v)}
            aria-label="Add field to Quick-Add menu"
            title="Add new field to Quick-Add menu"
            className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer shadow-xs"
          >
            {addingPreset ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </motion.button>
        </div>

        <AnimatePresence initial={false}>
          {addingPreset && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1 pb-2">
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as SplitCategory)}
                  className="h-9 rounded-xl bg-surface px-2.5 text-xs text-zinc-900 dark:text-zinc-100 ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] focus:outline-none"
                >
                  <option value="BANK">Bank</option>
                  <option value="WALLET">Wallet</option>
                  <option value="HAND">In Hand</option>
                  <option value="OTHER">Other</option>
                </select>
                <input
                  type="text"
                  placeholder="e.g., SBI, CSC Wallet, Cash in Hand..."
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (newLabel.trim()) {
                        createPresetMutation.mutate({
                          category: newCategory,
                          label: newLabel.trim(),
                        });
                      }
                    }
                  }}
                  autoFocus
                  className="flex-1 h-9 rounded-xl bg-surface px-3 text-xs text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
                <Button
                  type="button"
                  size="sm"
                  isLoading={createPresetMutation.isPending}
                  onClick={() => {
                    if (newLabel.trim()) {
                      createPresetMutation.mutate({
                        category: newCategory,
                        label: newLabel.trim(),
                      });
                    }
                  }}
                >
                  Save Field
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {presets.length === 0 ? (
          <p className="text-xs text-zinc-400 py-1">
            No quick-add fields yet. Click <strong>+</strong> above to add your Banks, Wallets, or Cash in Hand for all days.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => {
              const meta = SPLIT_CATEGORY_META[preset.category];
              return (
                <div
                  key={preset._id}
                  className="inline-flex items-center rounded-xl bg-surface ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(preset.category, preset.label)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer transition-colors"
                  >
                    <Plus className="h-3 w-3 text-emerald-500" />
                    <span>{preset.label}</span>
                    <span className="text-[10px] text-zinc-400 font-normal">({meta.title})</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: `Remove "${preset.label}"?`,
                        description:
                          'This will remove this field from the Quick-Add menu for all future days.',
                        confirmLabel: 'Remove Field',
                        variant: 'danger',
                      });
                      if (ok) {
                        deletePresetMutation.mutate(preset._id);
                      }
                    }}
                    aria-label={`Remove ${preset.label} from quick add`}
                    className="px-1.5 py-1.5 text-zinc-400 hover:text-rose-500 hover:bg-muted/50 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Editable Cash Entry Rows */}
      <div className="space-y-2">
        {rows.length === 0 ? (
          <div className="rounded-2xl bg-canvas px-4 py-6 text-center text-xs text-zinc-400">
            Select a field from the Quick-Add menu above to enter available cash.
          </div>
        ) : (
          rows.map((row) => {
            const meta = SPLIT_CATEGORY_META[row.category];
            return (
              <motion.div
                key={row.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-2 rounded-2xl bg-canvas px-3.5 py-2.5"
              >
                <Badge variant={meta.badge}>{meta.title}</Badge>
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex-1 truncate">
                  {row.label}
                </span>
                <div className="relative w-36">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">
                    ₹
                  </span>
                  <input
                    ref={(el) => {
                      amountInputRefs.current[row.id] = el;
                    }}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0"
                    value={row.amount}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, amount: val } : r))
                      );
                    }}
                    className="w-full h-10 sm:h-9 rounded-xl bg-surface pl-7 pr-2.5 text-right font-mono text-sm sm:text-xs font-bold text-zinc-950 dark:text-zinc-50 ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onChange((prev) => prev.filter((r) => r.id !== row.id))}
                  aria-label="Remove split row"
                  className="p-1.5 text-zinc-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })
        )}
      </div>

      {/* Live Totals Preview */}
      <div className="rounded-2xl bg-canvas p-4 space-y-2 text-xs">
        <div className="flex items-center justify-between font-bold text-zinc-950 dark:text-zinc-50">
          <span>{totalLabel}</span>
          <span className="font-mono text-base text-emerald-600 dark:text-emerald-400">
            {formatINR(total)}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-zinc-500 font-mono">
          <span>Bank: {formatINR(breakdown.bank)}</span>
          <span>Wallet: {formatINR(breakdown.wallet)}</span>
          <span>In Hand: {formatINR(breakdown.hand)}</span>
          <span>Other: {formatINR(breakdown.other)}</span>
        </div>
      </div>
    </div>
  );
}
