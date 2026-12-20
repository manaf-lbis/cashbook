'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowRight,
  ClipboardList,
  Wallet,
} from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { useMobileTabHistory } from '@/hooks/useMobileTabHistory';
import { formatINR, getTodayISTClient } from '@/lib/format';
import { useToast, useConfirm } from '@/components/providers/Providers';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { Modal } from '@/components/ui/Modal';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { DiscrepancyInfo } from './DiscrepancyInfo';
import {
  SplitUpEditor,
  SPLIT_CATEGORY_META,
  type SplitRow,
  type SplitCategory,
} from './SplitUpEditor';

dayjs.extend(utc);
dayjs.extend(timezone);
const IST = 'Asia/Kolkata';

type DayLifecycleStatus = 'NOT_OPENED' | 'DAY_OPENED' | 'CLOSED' | 'NOT_CLOSED';

interface SplitUpItem {
  category: SplitCategory;
  label: string;
  amount: number;
}

interface OpeningSplit {
  bank: number;
  hand: number;
  wallet: number;
  other?: number;
}

interface DailyLogItem {
  _id: string;
  logId: string;
  date: string;
  isOpened: boolean;
  openedAt?: string;
  isClosed: boolean;
  closedAt?: string;
  dayStatus: DayLifecycleStatus;
  openingSplit: OpeningSplit;
  openingSplitItems: SplitUpItem[];
  openingBalance: number;
  expectedOpeningBalance?: number;
  openingVariance?: number;
  closingSplitItems: SplitUpItem[];
  expectedClosingCash: number;
  actualClosingBalance?: number;
  variance?: number;
  paymentsBookTotal?: number;
  myMoney?: number;
  totalSales: number;
  paymentsGiven: number;
  paymentsGot: number;
  paymentsNet: number;
  totalExpenses: number;
  closingCash: number;
}

interface PaymentsBookSummary {
  totalYoullGet: number;
  totalYoullGive: number;
  paymentsBookTotal: number;
  netAvailableMyMoney: number;
}

interface ReconciliationWorkspace {
  todayStr: string;
  canOpen: boolean;
  canClose: boolean;
  currentLog: DailyLogItem;
  paymentsBookSummary: PaymentsBookSummary;
  expenses: Array<{ _id: string }>;
  history: DailyLogItem[];
}

function statusBadge(status: DayLifecycleStatus) {
  if (status === 'CLOSED') return <Badge variant="neutral">Day Closed</Badge>;
  if (status === 'DAY_OPENED') return <Badge variant="success">Day Opened</Badge>;
  if (status === 'NOT_CLOSED') return <Badge variant="danger">Not Closed</Badge>;
  return <Badge variant="warning">Not Opened</Badge>;
}

function formatDiff(val: number) {
  return `${val >= 0 ? '+' : '-'}${formatINR(Math.abs(val))}`;
}

export function CashEndView() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const confirmDialog = useConfirm();

  const [todayStr, setTodayStr] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [mobileTab, setMobileTab] = useMobileTabHistory<'statement' | 'days'>('statement');

  useEffect(() => {
    const t = getTodayISTClient();
    setTodayStr(t);
    setSelectedDate((prev) => prev || t);
  }, []);

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeRows, setCloseRows] = useState<SplitRow[]>([]);
  const [closeNotes, setCloseNotes] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['reconciliation', selectedDate],
    enabled: !!selectedDate,
    queryFn: () =>
      apiClient.get<ReconciliationWorkspace>(
        `/api/v1/reconciliation?date=${selectedDate}&days=14`
      ),
    placeholderData: keepPreviousData,
  });

  const closeDayMutation = useMutation({
    mutationFn: (payload: { date: string; splitItems: SplitUpItem[]; notes?: string }) =>
      apiClient.post('/api/v1/reconciliation/close', payload),
    onSuccess: () => {
      showToast('Day Closed & locked');
      queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setCloseModalOpen(false);
    },
    onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to close day'),
  });

  if (!selectedDate || isLoading || !data) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  const { currentLog, canOpen, canClose, expenses, paymentsBookSummary, history } = data;
  const expectedCash =
    currentLog.expectedClosingCash ??
    currentLog.openingBalance +
      currentLog.totalSales +
      (currentLog.paymentsNet || 0) -
      currentLog.totalExpenses;

  const hasOpeningDiscrepancy =
    currentLog.isOpened &&
    currentLog.openingVariance !== undefined &&
    currentLog.openingVariance !== 0;

  const hasClosingDiscrepancy =
    currentLog.isClosed &&
    currentLog.variance !== undefined &&
    currentLog.variance !== 0;

  const openingTooltip = hasOpeningDiscrepancy
    ? `Opening was ${currentLog.openingVariance! > 0 ? 'excess' : 'short'} by ${formatINR(
        Math.abs(currentLog.openingVariance!)
      )} (Expected ${formatINR(currentLog.expectedOpeningBalance || 0)}, Opened ${formatINR(
        currentLog.openingBalance
      )})`
    : '';

  const closingTooltip = hasClosingDiscrepancy
    ? `Closing was ${currentLog.variance! > 0 ? 'excess' : 'short'} by ${formatINR(
        Math.abs(currentLog.variance!)
      )} (Expected ${formatINR(expectedCash)}, Counted ${formatINR(currentLog.closingCash)})`
    : '';

  // My Money is only shown AFTER closing
  const closedPaymentsBookTotal =
    currentLog.paymentsBookTotal ?? paymentsBookSummary.paymentsBookTotal;
  const closedMyMoney =
    currentLog.myMoney ?? currentLog.closingCash - closedPaymentsBookTotal;

  const startCloseModal = () => {
    setApiError(null);
    setCloseNotes('');
    if (currentLog.openingSplitItems && currentLog.openingSplitItems.length > 0) {
      setCloseRows(
        currentLog.openingSplitItems.map((item, idx) => ({
          id: `close-${idx}-${Date.now()}`,
          category: item.category,
          label: item.label,
          amount: String(item.amount),
        }))
      );
    } else {
      setCloseRows([]);
    }
    setCloseModalOpen(true);
  };

  const shiftDate = (deltaDays: number) => {
    const next = dayjs.tz(selectedDate, IST).add(deltaDays, 'day').format('YYYY-MM-DD');
    setSelectedDate(next);
  };

  const activeSplitItems =
    currentLog.isClosed && currentLog.closingSplitItems.length > 0
      ? currentLog.closingSplitItems
      : currentLog.openingSplitItems;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas px-0 lg:px-4 lg:pb-4">
      {/* Mobile Segmented Control + Quick Action (Matches Day Book & Expenses) */}
      <div className="lg:hidden shrink-0 sticky top-0 z-20 bg-surface px-3 py-2 flex items-center gap-2 border-b border-zinc-200/50 dark:border-zinc-800/50">
        <div className="flex-1 grid grid-cols-2 rounded-2xl bg-muted p-1 gap-1">
          {(
            [
              { id: 'statement', label: dayjs.tz(selectedDate, IST).format('DD MMM') },
              { id: 'days', label: `Days (${history.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className="relative min-h-[34px] rounded-xl text-xs font-semibold cursor-pointer"
            >
              {mobileTab === tab.id && (
                <motion.div
                  layoutId="cash-end-mobile-tab"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-surface shadow-sm"
                />
              )}
              <span
                className={`relative z-10 ${
                  mobileTab === tab.id ? 'text-zinc-950 dark:text-zinc-50' : 'text-zinc-500'
                }`}
              >
                {tab.label}
              </span>
            </button>
          ))}
        </div>

        {canOpen && (
          <Link href="/reconciliation/open" className="shrink-0">
            <Button size="sm" className="h-[38px] px-3 rounded-xl">
              <Unlock className="h-3.5 w-3.5" />
              Open
            </Button>
          </Link>
        )}
        {canClose && (
          <Button
            size="sm"
            variant="danger"
            onClick={startCloseModal}
            className="shrink-0 h-[38px] px-3 rounded-xl"
          >
            <Lock className="h-3.5 w-3.5" />
            Close
          </Button>
        )}
        {!canOpen && !canClose && (
          <Link href="/reconciliation/logs" className="shrink-0">
            <Button size="sm" variant="outline" className="h-[38px] px-3 rounded-xl">
              <ClipboardList className="h-3.5 w-3.5" />
              Logs
            </Button>
          </Link>
        )}
      </div>

      {/* 2-Pane Floating Layout (Consistent with Day Book, Payments & Expenses) */}
      <div className="flex-1 flex gap-3 min-h-0 overflow-hidden">
        {/* LEFT PANE: Date Switcher, Recent Days & Primary Actions */}
        <section
          className={`${
            mobileTab === 'days' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex lg:flex-none flex-col w-full lg:w-80 shrink-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          <div className="shrink-0 sticky top-0 z-10 bg-surface p-4 space-y-3 border-b border-zinc-200/50 dark:border-zinc-800/50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Calculator className="h-4 w-4" />
                </div>
                <div>
                  <h1 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">Cash-End</h1>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Daily Register</p>
                </div>
              </div>
              {selectedDate !== todayStr && (
                <Button size="sm" variant="secondary" onClick={() => setSelectedDate(todayStr)}>
                  Today
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-canvas p-1.5">
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                aria-label="Previous day"
                onClick={() => shiftDate(-1)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-surface hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </motion.button>
              <input
                type="date"
                aria-label="Select reconciliation date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value);
                    setMobileTab('statement');
                  }
                }}
                className="bg-transparent font-mono text-xs font-bold text-zinc-950 dark:text-zinc-50 focus:outline-none cursor-pointer text-center"
              />
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                aria-label="Next day"
                onClick={() => shiftDate(1)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-surface hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </motion.button>
            </div>
          </div>

          {/* Scrollable Recent Days List */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 py-2.5 space-y-1.5">
            {history.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-zinc-400">
                No past logs yet. Open Today to begin.
              </p>
            ) : (
              history.map((row) => {
                const selected = row.date === selectedDate;
                const d = dayjs.tz(row.date, IST);
                return (
                  <motion.button
                    key={row._id}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => {
                      setSelectedDate(row.date);
                      setMobileTab('statement');
                    }}
                    className={`relative w-full rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      selected ? '' : 'hover:bg-canvas/80'
                    }`}
                  >
                    {selected && (
                      <motion.div
                        layoutId="cashend-day-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15"
                      />
                    )}
                    <div className="relative z-10 min-w-0">
                      <p className="text-xs font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                        {row.date === todayStr ? `Today, ${d.format('DD MMM')}` : d.format('ddd, DD MMM YYYY')}
                      </p>
                      <div className="mt-1">{statusBadge(row.dayStatus)}</div>
                    </div>
                    <div className="relative z-10 text-right shrink-0">
                      <p className="font-mono text-xs font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
                        {formatINR(row.closingCash)}
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        {row.isClosed ? 'Closed' : 'Closing'}
                      </p>
                    </div>
                  </motion.button>
                );
              })
            )}
          </div>

          {/* Left Pane Footer Actions */}
          <div className="shrink-0 p-3 space-y-2 border-t border-zinc-200/50 dark:border-zinc-800/50">
            {canOpen && (
              <Link href="/reconciliation/open" className="block">
                <Button className="w-full">
                  <Unlock className="h-4 w-4" />
                  Open Day
                </Button>
              </Link>
            )}
            {canClose && (
              <Button variant="danger" className="w-full" onClick={startCloseModal}>
                <Lock className="h-4 w-4" />
                Close Day
              </Button>
            )}
            <Link href="/reconciliation/logs" className="block">
              <Button variant="secondary" className="w-full">
                <ClipboardList className="h-4 w-4" />
                Daily Audit Logs
              </Button>
            </Link>
          </div>
        </section>

        {/* RIGHT PANE: Selected Day Cash-End Statement & Split-Up */}
        <section
          className={`${
            mobileTab === 'statement' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex flex-col flex-1 min-w-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          {/* Sticky Right Pane Header */}
          <div className="shrink-0 sticky top-0 z-10 bg-surface border-b border-zinc-200/50 dark:border-zinc-800/50 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                  {dayjs.tz(selectedDate, IST).format('dddd, DD MMM YYYY')}
                </h2>
                {statusBadge(currentLog.dayStatus)}
              </div>
              <p className="text-xs text-zinc-400 font-mono mt-0.5">{currentLog.logId}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right hidden sm:block">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  {currentLog.isClosed ? 'Closed Cash' : 'Closing Cash'}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  {hasClosingDiscrepancy && (
                    <DiscrepancyInfo message={closingTooltip} align="right" />
                  )}
                  <RollingNumber
                    value={currentLog.closingCash}
                    className="text-lg font-bold text-emerald-600 dark:text-emerald-400"
                  />
                </div>
              </div>
              <Link href="/reconciliation/logs" className="hidden lg:inline-flex">
                <Button size="sm" variant="outline">
                  Audit Logs
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-5">
            {/* Lifecycle Notice */}
            {currentLog.dayStatus === 'NOT_OPENED' && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    {selectedDate === todayStr
                      ? 'Today is not opened yet. Open Day before closing.'
                      : 'Past day was not opened and cannot be opened retroactively.'}
                  </span>
                </div>
                {canOpen && (
                  <Link href="/reconciliation/open" className="shrink-0">
                    <Button size="sm">Open Day</Button>
                  </Link>
                )}
              </div>
            )}

            {currentLog.dayStatus === 'NOT_CLOSED' && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 flex items-center gap-2 text-xs text-rose-900 dark:text-rose-200">
                <Clock className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>Missed 11:59 PM close — marked as Not Closed.</span>
              </div>
            )}

            {/* MY MONEY CARD — Shown ONLY AFTER Day Closing */}
            {currentLog.isClosed && (
              <div className="rounded-2xl bg-emerald-500/8 dark:bg-emerald-500/12 p-4 sm:p-5 ring-1 ring-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <Wallet className="h-4 w-4" />
                    <span>My Money</span>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                  <RollingNumber
                    value={closedMyMoney}
                    className={`mt-1 text-2xl sm:text-3xl font-bold tabular-nums ${
                      closedMyMoney < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-zinc-950 dark:text-zinc-50'
                    }`}
                  />
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {closedPaymentsBookTotal > 0
                      ? `Closed Cash (${formatINR(currentLog.closingCash)}) − Payments Book (${formatINR(closedPaymentsBookTotal)} payable)`
                      : closedPaymentsBookTotal < 0
                      ? `Closed Cash (${formatINR(currentLog.closingCash)}) + Payments Book (${formatINR(Math.abs(closedPaymentsBookTotal))} receivable)`
                      : `Closed Cash (${formatINR(currentLog.closingCash)}) · Payments Book settled (₹0)`}
                  </p>
                </div>
                <div className="flex gap-2.5 text-xs shrink-0">
                  <div className="rounded-xl bg-surface px-3 py-2">
                    <p className="text-[11px] text-zinc-400">Closed</p>
                    <p className="font-mono font-bold text-zinc-950 dark:text-zinc-50">
                      {formatINR(currentLog.closingCash)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface px-3 py-2">
                    <p className="text-[11px] text-zinc-400">Payments</p>
                    <p className="font-mono font-bold text-zinc-950 dark:text-zinc-50">
                      {formatDiff(closedPaymentsBookTotal)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Hairline Cash-End Statement */}
            <div className="rounded-2xl bg-canvas p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between py-1">
                <span className="text-zinc-600 dark:text-zinc-400">Opening balance</span>
                <div className="flex items-center gap-1.5">
                  {hasOpeningDiscrepancy && (
                    <DiscrepancyInfo message={openingTooltip} align="right" />
                  )}
                  <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
                    {formatINR(currentLog.openingBalance)}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between py-1 border-t border-zinc-200/50 dark:border-zinc-800/50">
                <Link href="/daybook" className="text-zinc-600 dark:text-zinc-400 hover:underline">
                  + Daybook sales
                </Link>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +{formatINR(currentLog.totalSales)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-t border-zinc-200/50 dark:border-zinc-800/50">
                <Link href="/payments" className="text-zinc-600 dark:text-zinc-400 hover:underline">
                  ± Today payments (Got − Gave)
                </Link>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    (currentLog.paymentsNet || 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatDiff(currentLog.paymentsNet || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-t border-zinc-200/50 dark:border-zinc-800/50">
                <Link href="/expenses" className="text-zinc-600 dark:text-zinc-400 hover:underline">
                  − Expenses ({expenses.length})
                </Link>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  -{formatINR(currentLog.totalExpenses)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-zinc-200/80 dark:border-zinc-800/80">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Expected cash
                </span>
                <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
                  {formatINR(expectedCash)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80">
                <span className="font-bold text-zinc-950 dark:text-zinc-50">
                  {currentLog.isClosed ? 'Closed cash' : 'Closing cash'}
                </span>
                <div className="flex items-center gap-1.5">
                  {hasClosingDiscrepancy && (
                    <DiscrepancyInfo message={closingTooltip} align="right" />
                  )}
                  <span className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR(currentLog.closingCash)}
                  </span>
                </div>
              </div>
            </div>

            {/* Itemized Split-Up */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {currentLog.isClosed ? 'Closing Cash Split-Up' : 'Opening Cash Split-Up'}
              </h3>
              {activeSplitItems.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">
                  No split-up recorded for {selectedDate} yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {activeSplitItems.map((item, idx) => {
                    const meta = SPLIT_CATEGORY_META[item.category] || SPLIT_CATEGORY_META.OTHER;
                    return (
                      <div
                        key={`${item.category}-${item.label}-${idx}`}
                        className="rounded-2xl bg-canvas px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-zinc-500">{meta.icon}</span>
                            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {item.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">{meta.title}</p>
                        </div>
                        <span className="font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50 tabular-nums shrink-0">
                          {formatINR(item.amount)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Close Day Modal */}
      <Modal
        isOpen={closeModalOpen}
        onClose={() => setCloseModalOpen(false)}
        maxWidth="lg"
        title={`Close Day — ${selectedDate}`}
        subtitle="Closing is allowed until 11:59 PM today and locks the day permanently."
      >
        <form
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            setApiError(null);
            const items: SplitUpItem[] = closeRows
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

            const total = items.reduce((s, i) => s + i.amount, 0);
            const ok = await confirmDialog({
              title: `Close Day (${selectedDate})?`,
              description: `Lock Closing Cash at ${formatINR(total)}? Closing cannot be edited after confirmation.`,
              confirmLabel: 'Confirm & Close Day',
              variant: 'danger',
            });
            if (!ok) return;

            closeDayMutation.mutate({
              date: selectedDate,
              splitItems: items,
              notes: closeNotes.trim() || undefined,
            });
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={apiError} />

          <div className="rounded-2xl bg-canvas p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                Expected Cash
              </span>
              <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {formatINR(expectedCash)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="rounded-xl bg-surface px-2.5 py-2">
                <p className="text-zinc-400">Opening</p>
                <p className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                  {formatINR(currentLog.openingBalance)}
                </p>
              </div>
              <div className="rounded-xl bg-surface px-2.5 py-2">
                <p className="text-zinc-400">+ Daybook</p>
                <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  +{formatINR(currentLog.totalSales)}
                </p>
              </div>
              <div className="rounded-xl bg-surface px-2.5 py-2">
                <p className="text-zinc-400">+ Payments</p>
                <p
                  className={`font-mono font-bold ${
                    (currentLog.paymentsNet || 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatDiff(currentLog.paymentsNet || 0)}
                </p>
              </div>
              <div className="rounded-xl bg-surface px-2.5 py-2">
                <p className="text-zinc-400">− Expenses</p>
                <p className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  -{formatINR(currentLog.totalExpenses)}
                </p>
              </div>
            </div>
          </div>

          <SplitUpEditor
            rows={closeRows}
            onChange={setCloseRows}
            totalLabel="Total Closing Cash"
          />

          <input
            type="text"
            placeholder="Optional closing notes..."
            value={closeNotes}
            onChange={(e) => setCloseNotes(e.target.value)}
            className="w-full h-9 rounded-xl bg-canvas px-3 text-xs text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setCloseModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" isLoading={closeDayMutation.isPending}>
              Confirm &amp; Close Day
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
