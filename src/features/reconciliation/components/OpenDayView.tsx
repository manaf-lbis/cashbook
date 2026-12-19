'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowLeft, Unlock, CheckCircle2, Lock } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatINR, getTodayISTClient } from '@/lib/format';
import { useToast, useConfirm } from '@/components/providers/Providers';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { SplitUpEditor, type SplitRow, type SplitCategory } from './SplitUpEditor';

interface SplitUpItem {
  category: SplitCategory;
  label: string;
  amount: number;
}

interface WorkspacePayload {
  todayStr: string;
  canOpen: boolean;
  currentLog: {
    logId: string;
    date: string;
    isOpened: boolean;
    openingBalance: number;
  };
  previousClosedPrefill: {
    sourceDate: string;
    total: number;
    splitItems: SplitUpItem[];
  } | null;
  openingExpectedBreakdown: {
    previousClosedCash: number;
    previousClosedDate: string | null;
    unreconciledSales: number;
    unreconciledPaymentsGiven: number;
    unreconciledPaymentsGot: number;
    unreconciledPaymentsNet: number;
    unreconciledExpenses: number;
    expectedOpeningCash: number;
  };
}

export function OpenDayView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const confirmDialog = useConfirm();

  const [todayStr, setTodayStr] = useState<string>('');
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [notes, setNotes] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    setTodayStr(getTodayISTClient());
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['reconciliation', 'open-page', todayStr],
    enabled: !!todayStr,
    queryFn: () => apiClient.get<WorkspacePayload>(`/api/v1/reconciliation?date=${todayStr}&days=1`),
  });

  useEffect(() => {
    if (!data || initialized) return;
    const prefill = data.previousClosedPrefill;
    if (prefill && prefill.splitItems.length > 0) {
      setRows(
        prefill.splitItems.map((item, idx) => ({
          id: `prefill-${idx}-${Date.now()}`,
          category: item.category,
          label: item.label,
          amount: String(item.amount),
        }))
      );
    } else if (data.openingExpectedBreakdown.expectedOpeningCash > 0) {
      setRows([
        {
          id: `prefill-total-${Date.now()}`,
          category: 'HAND',
          label: 'Cash in Hand',
          amount: String(data.openingExpectedBreakdown.expectedOpeningCash),
        },
      ]);
    }
    setInitialized(true);
  }, [data, initialized]);

  const openDayMutation = useMutation({
    mutationFn: (payload: { date: string; splitItems: SplitUpItem[]; notes?: string }) =>
      apiClient.post('/api/v1/reconciliation/open', payload),
    onSuccess: () => {
      showToast('Day Opened & locked');
      queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      router.push('/reconciliation');
    },
    onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to open day'),
  });

  if (!todayStr || isLoading || !data) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const expBreak = data.openingExpectedBreakdown;
  const enteredDiff = total - expBreak.expectedOpeningCash;

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-20 lg:pb-6">
      {/* Compact Sticky Header */}
      <div className="sticky top-14 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-canvas/90 backdrop-blur-xl border-b border-zinc-200/50 dark:border-zinc-800/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/reconciliation" className="shrink-0">
            <Button size="sm" variant="ghost" className="whitespace-nowrap px-2.5">
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back</span>
            </Button>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 truncate">
                Day Opening
              </h1>
              <Badge variant="neutral">{todayStr}</Badge>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              Locks Opening Balance once confirmed
            </p>
          </div>
        </div>
      </div>

      {data.currentLog.isOpened ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-surface p-8 shadow-sm text-center space-y-3"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
            Today is already Day Opened
          </h2>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Opening Balance is locked at{' '}
            <strong className="font-mono">{formatINR(data.currentLog.openingBalance)}</strong> and cannot be edited.
          </p>
          <Link href="/reconciliation" className="inline-block pt-2">
            <Button>
              <Lock className="h-3.5 w-3.5" />
              Go to Cash-End
            </Button>
          </Link>
        </motion.div>
      ) : (
        <motion.form
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            setApiError(null);
            const items: SplitUpItem[] = rows
              .filter((r) => r.label.trim())
              .map((r) => ({
                category: r.category,
                label: r.label.trim(),
                amount: Number(r.amount || 0),
              }));

            if (items.length === 0) {
              setApiError('Add at least one cash field using the + Quick-Add menu.');
              return;
            }
            if (items.some((i) => isNaN(i.amount) || i.amount < 0)) {
              setApiError('All amounts must be 0 or greater.');
              return;
            }

            const ok = await confirmDialog({
              title: `Open Day (${todayStr})?`,
              description: `Lock Opening Balance at ${formatINR(total)}? Opening cannot be edited after confirmation.`,
              confirmLabel: 'Confirm & Open Day',
            });
            if (!ok) return;

            openDayMutation.mutate({
              date: todayStr,
              splitItems: items,
              notes: notes.trim() || undefined,
            });
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={apiError} />

          {/* Unified Expected Cash Summary Sheet */}
          <div className="rounded-3xl bg-surface p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Expected Available Cash
                </p>
                <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatINR(expBreak.expectedOpeningCash)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Variance
                </p>
                <p
                  className={`font-mono text-sm font-bold tabular-nums ${
                    enteredDiff === 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {enteredDiff >= 0 ? '+' : '-'}
                  {formatINR(Math.abs(enteredDiff))}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-zinc-200/50 dark:border-zinc-800/50 text-[11px]">
              <div>
                <p className="text-zinc-400">Prev Closed</p>
                <p className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                  {formatINR(expBreak.previousClosedCash)}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">+ Daybook</p>
                <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  +{formatINR(expBreak.unreconciledSales)}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">+ Payments Net</p>
                <p
                  className={`font-mono font-bold ${
                    expBreak.unreconciledPaymentsNet >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {expBreak.unreconciledPaymentsNet >= 0 ? '+' : '-'}
                  {formatINR(Math.abs(expBreak.unreconciledPaymentsNet))}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">− Expenses</p>
                <p className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  -{formatINR(expBreak.unreconciledExpenses)}
                </p>
              </div>
            </div>

            {data.previousClosedPrefill && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 rounded-xl px-3 py-2">
                Autofilled from {data.previousClosedPrefill.sourceDate} ({formatINR(data.previousClosedPrefill.total)}). Editable before opening.
              </p>
            )}
          </div>

          {/* Split-Up Editor Card */}
          <div className="rounded-3xl bg-surface p-4 sm:p-5 shadow-sm space-y-4">
            <SplitUpEditor
              rows={rows}
              onChange={setRows}
              totalLabel="Total Opening Cash"
            />
            <input
              type="text"
              placeholder="Optional opening notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-10 rounded-xl bg-canvas px-3.5 text-xs text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          {/* Sticky Mobile Thumb-Friendly CTA Bar */}
          <div className="fixed bottom-[64px] inset-x-0 z-30 lg:static bg-surface/95 lg:bg-transparent backdrop-blur-xl lg:backdrop-blur-none border-t border-zinc-200/50 dark:border-zinc-800/50 lg:border-0 px-4 py-2.5 lg:p-0 flex items-center justify-between lg:justify-end gap-3">
            <div className="lg:hidden">
              <p className="text-[10px] text-zinc-400 uppercase font-semibold">Opening Total</p>
              <p className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {formatINR(total)}
              </p>
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <Link href="/reconciliation" className="hidden sm:inline-flex">
                <Button type="button" variant="ghost">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" isLoading={openDayMutation.isPending} className="min-h-[42px]">
                <Unlock className="h-4 w-4" />
                Confirm &amp; Open Day
              </Button>
            </div>
          </div>
        </motion.form>
      )}
    </div>
  );
}
