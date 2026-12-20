'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  BookOpen,
  Receipt,
  Calculator,
  History,
  Landmark,
  CheckCircle2,
  Circle,
  ChevronRight,
  Lock,
  Unlock,
  Clock,
  Scale,
  X,
} from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/apiClient';
import { formatDate, formatINR, getCurrentMonthISTClient, getTodayISTClient } from '@/lib/format';
import { useToast } from '@/components/providers/Providers';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Alert } from '@/components/ui/Alert';
import { DiscrepancyInfo } from '@/features/reconciliation';

interface DashboardSummary {
  liquidity: { cashInHand: number; bankBalancesTotal: number; totalLiquidity: number };
  receivables: { totalOutstanding: number };
  netPosition: number;
  monthlyExpensesTotal?: number;
}

interface AccountItem {
  _id: string;
  name: string;
  type: string;
  balance: number;
}

type DayLifecycleStatus = 'NOT_OPENED' | 'DAY_OPENED' | 'CLOSED' | 'NOT_CLOSED';

interface DailyLogItem {
  _id: string;
  date: string;
  isOpened: boolean;
  isClosed: boolean;
  dayStatus: DayLifecycleStatus;
  openingBalance: number;
  expectedOpeningBalance?: number;
  openingVariance?: number;
  totalSales: number;
  totalExpenses: number;
  expectedClosingCash: number;
  closingCash?: number;
  closingVariance?: number;
}

interface ReconciliationWorkspace {
  todayStr: string;
  canOpen: boolean;
  canClose: boolean;
  currentLog: DailyLogItem;
  paymentsBookSummary: {
    totalYoullGet: number;
    totalYoullGive: number;
    paymentsBookTotal: number;
    netAvailableMyMoney: number;
  };
  history: DailyLogItem[];
}

const containerVariants = {
  hidden: { opacity: 1 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.03 },
  },
};

const itemVariants = {
  hidden: { opacity: 1, y: 0 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, stiffness: 360, damping: 28 },
  },
};

function getDayStatusBadge(status: DayLifecycleStatus) {
  if (status === 'CLOSED') {
    return (
      <Badge variant="neutral">
        <Lock className="h-3 w-3 mr-1" />
        Day Closed
      </Badge>
    );
  }
  if (status === 'DAY_OPENED') {
    return (
      <Badge variant="success">
        <Unlock className="h-3 w-3 mr-1" />
        Day Opened
      </Badge>
    );
  }
  if (status === 'NOT_CLOSED') {
    return (
      <Badge variant="danger">
        <Clock className="h-3 w-3 mr-1" />
        Not Closed
      </Badge>
    );
  }
  return (
    <Badge variant="warning">
      <Clock className="h-3 w-3 mr-1" />
      Not Opened
    </Badge>
  );
}

export function DashboardView() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [transferOpen, setTransferOpen] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [amountError, setAmountError] = useState<string | undefined>();
  const [transferError, setTransferError] = useState<string | null>(null);
  const [checklistDismissed, setChecklistDismissed] = useState(true);

  useEffect(() => {
    setChecklistDismissed(localStorage.getItem('cashbook_checklist_dismissed') === '1');
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiClient.get<DashboardSummary>('/api/v1/dashboard'),
  });

  const { data: recon, isLoading: reconLoading } = useQuery({
    queryKey: ['reconciliation', 'home'],
    queryFn: () => apiClient.get<ReconciliationWorkspace>('/api/v1/reconciliation?days=6'),
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => apiClient.get<AccountItem[]>('/api/v1/accounts'),
  });

  const currentMonthKey = getCurrentMonthISTClient();

  const { data: billersCheck } = useQuery({
    queryKey: ['daybook', 'billers', currentMonthKey],
    queryFn: () =>
      apiClient.get<{
        totalMonthSales: number;
        totalMonthBills: number;
        billers: Array<{ _id: string }>;
      }>(`/api/v1/daybook/billers?monthKey=${currentMonthKey}`),
  });

  const { data: creditsCheck } = useQuery({
    queryKey: ['payments', 'credits'],
    queryFn: () =>
      apiClient.get<{ credits: Array<{ _id: string }> }>('/api/v1/credits'),
  });

  const transferMutation = useMutation({
    mutationFn: (payload: {
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      remarks?: string;
    }) => apiClient.post('/api/v1/accounts/transfer', payload),
    onSuccess: () => {
      showToast('Funds transferred');
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      setTransferOpen(false);
      setAmount('');
      setRemarks('');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Transfer failed', 'error');
    },
  });

  if (isLoading || reconLoading || !data) return <PageSkeleton />;

  const todayStr = recon?.todayStr || getTodayISTClient();
  const currentLog = recon?.currentLog;
  const dayStatus: DayLifecycleStatus = currentLog?.dayStatus || 'NOT_OPENED';
  const paymentsSummary = recon?.paymentsBookSummary;

  const totalLiq = data.liquidity.totalLiquidity;
  const cashPct = totalLiq > 0 ? Math.round((data.liquidity.cashInHand / totalLiq) * 100) : 100;

  const heroCashLabel =
    dayStatus === 'CLOSED'
      ? 'Counted Closing Cash'
      : dayStatus === 'DAY_OPENED'
      ? 'Expected Cash Today'
      : 'Expected Opening Cash';

  const heroCashValue =
    dayStatus === 'CLOSED'
      ? currentLog?.closingCash ?? currentLog?.expectedClosingCash ?? 0
      : dayStatus === 'DAY_OPENED'
      ? currentLog?.expectedClosingCash ?? 0
      : currentLog?.expectedOpeningBalance ?? currentLog?.openingBalance ?? 0;

  const openingVariance = currentLog?.openingVariance ?? 0;
  const closingVariance = currentLog?.closingVariance ?? 0;
  const activeDiscrepancyMessage =
    dayStatus === 'CLOSED' && closingVariance !== 0
      ? `Closing was ${closingVariance > 0 ? 'excess' : 'short'} by ${formatINR(
          Math.abs(closingVariance)
        )} (Expected ${formatINR(currentLog?.expectedClosingCash ?? 0)}, Counted ${formatINR(
          currentLog?.closingCash ?? 0
        )})`
      : currentLog?.isOpened && openingVariance !== 0
      ? `Opening was ${openingVariance > 0 ? 'excess' : 'short'} by ${formatINR(
          Math.abs(openingVariance)
        )} (Expected ${formatINR(currentLog?.expectedOpeningBalance ?? 0)}, Opened ${formatINR(
          currentLog?.openingBalance ?? 0
        )})`
      : null;

  const checklistSteps = [
    {
      id: 'account',
      label: 'Cash or Bank account configured',
      done: accounts.length > 0,
      href: '/',
    },
    {
      id: 'biller',
      label: 'Billing person added in Day Book',
      done: (billersCheck?.billers?.length || 0) > 0,
      href: '/daybook',
    },
    {
      id: 'sale',
      label: 'First Day Book sale recorded',
      done: (billersCheck?.totalMonthBills || 0) > 0,
      href: '/daybook',
    },
    {
      id: 'payment',
      label: 'First customer payment party added',
      done: (creditsCheck?.credits?.length || 0) > 0,
      href: '/payments',
    },
  ];
  const completedSteps = checklistSteps.filter((s) => s.done).length;

  const accountOptions = accounts.map((a) => ({
    value: a._id,
    label: `${a.name} (${formatINR(a.balance)})`,
  }));

  const recentLogs = (recon?.history || []).slice(0, 4);

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-5 sm:space-y-6 pb-8"
    >
      {/* Top Store Header & Contextual Action Bar */}
      <motion.div
        variants={itemVariants}
        className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
              CSC Ammaveedu
            </h1>
            {getDayStatusBadge(dayStatus)}
          </div>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {formatDate(todayStr, 'dddd, DD MMMM YYYY')} · Daily Cash & Ledger Overview
          </p>
        </div>

        {/* Mobile 2x2 Grid / Desktop Inline Dock — all >= 44px tap targets */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
          {recon?.canOpen ? (
            <Link href="/reconciliation/open" className="col-span-2 sm:col-span-1">
              <Button variant="primary" size="md" className="w-full sm:w-auto min-h-[44px]">
                <Unlock className="h-4 w-4" />
                Open Today&apos;s Day
              </Button>
            </Link>
          ) : recon?.canClose ? (
            <Link href="/reconciliation" className="col-span-2 sm:col-span-1">
              <Button variant="primary" size="md" className="w-full sm:w-auto min-h-[44px]">
                <Lock className="h-4 w-4" />
                Close Day
              </Button>
            </Link>
          ) : (
            <Link href="/reconciliation" className="col-span-2 sm:col-span-1">
              <Button variant="secondary" size="md" className="w-full sm:w-auto min-h-[44px]">
                <Calculator className="h-4 w-4" />
                Cash-End
              </Button>
            </Link>
          )}

          <Link href="/daybook">
            <Button variant="outline" size="md" className="w-full sm:w-auto min-h-[44px]">
              <BookOpen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Day Book
            </Button>
          </Link>

          <Link href="/payments">
            <Button variant="outline" size="md" className="w-full sm:w-auto min-h-[44px]">
              <ArrowLeftRight className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Payments
            </Button>
          </Link>

          <Link href="/expenses" className="col-span-2 sm:col-span-1">
            <Button variant="outline" size="md" className="w-full sm:w-auto min-h-[44px]">
              <Receipt className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              Expenses
            </Button>
          </Link>
        </div>
      </motion.div>

      {/* Hero Row: Today's Register + My Money */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Today's Register Snapshot */}
        <motion.section
          variants={itemVariants}
          className="lg:col-span-7 rounded-3xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  {heroCashLabel}
                </span>
                {activeDiscrepancyMessage && (
                  <DiscrepancyInfo message={activeDiscrepancyMessage} align="left" />
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-3">
                <RollingNumber
                  value={heroCashValue}
                  className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-zinc-950 dark:text-zinc-50"
                />
              </div>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Wallet className="h-5 w-5" />
            </span>
          </div>

          {/* 4-Part Daily Ledger Formula Strip */}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-canvas px-3.5 py-3">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Opening</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-zinc-950 dark:text-zinc-50 truncate">
                {formatINR(currentLog?.openingBalance ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl bg-canvas px-3.5 py-3">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Day Book Sales
              </p>
              <p className="mt-1 text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                +{formatINR(currentLog?.totalSales ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl bg-canvas px-3.5 py-3">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Expenses</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400 truncate">
                -{formatINR(currentLog?.totalExpenses ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl bg-canvas px-3.5 py-3">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {dayStatus === 'CLOSED' ? 'Counted' : 'Expected'}
              </p>
              <p className="mt-1 text-sm font-bold tabular-nums text-zinc-950 dark:text-zinc-50 truncate">
                {formatINR(
                  dayStatus === 'CLOSED'
                    ? currentLog?.closingCash ?? 0
                    : currentLog?.expectedClosingCash ?? 0
                )}
              </p>
            </div>
          </div>

          <div className="mt-4 pt-3 flex items-center justify-between gap-3 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 truncate">
              {dayStatus === 'NOT_OPENED'
                ? 'Open today’s register to start tracking live cash.'
                : dayStatus === 'DAY_OPENED'
                ? 'Register is open. Close before 11:59 PM.'
                : 'Today’s register is closed and locked.'}
            </span>
            <Link
              href={recon?.canOpen ? '/reconciliation/open' : '/reconciliation'}
              className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0 py-1"
            >
              {recon?.canOpen ? 'Open Day' : 'Cash-End'}
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>

        {/* My Money & Payments Position */}
        <motion.section
          variants={itemVariants}
          className="lg:col-span-5 rounded-3xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                My Money (Net Available)
              </span>
              <div className="mt-2">
                <RollingNumber
                  value={paymentsSummary?.netAvailableMyMoney ?? data.netPosition}
                  className="text-3xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400"
                />
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Cash after settling all customer dues &amp; payables
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Scale className="h-5 w-5" />
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-canvas px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500" />
                <span>You&apos;ll Get</span>
              </div>
              <p className="mt-1 text-sm sm:text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                {formatINR(paymentsSummary?.totalYoullGet ?? data.receivables.totalOutstanding)}
              </p>
            </div>
            <div className="rounded-2xl bg-canvas px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <ArrowUpRight className="h-3.5 w-3.5 text-rose-500" />
                <span>You&apos;ll Give</span>
              </div>
              <p className="mt-1 text-sm sm:text-base font-bold tabular-nums text-rose-600 dark:text-rose-400 truncate">
                {formatINR(paymentsSummary?.totalYoullGive ?? 0)}
              </p>
            </div>
          </div>

          <div className="mt-4 pt-3 flex items-center justify-between gap-3 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">
              Payments Net:{' '}
              <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                {formatINR(paymentsSummary?.paymentsBookTotal ?? 0)}
              </span>
            </span>
            <Link
              href="/payments"
              className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 py-1"
            >
              Open Payments
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>
      </div>

      {/* Middle Row: Books Shortcuts + Accounts & Liquidity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* 4 Core Books */}
        <motion.section
          variants={itemVariants}
          className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
        >
          <Link
            href="/daybook"
            className="group rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] hover:ring-emerald-500/30 transition-all flex flex-col justify-between min-h-[128px]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <BookOpen className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">Day Book</h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">This month sales</p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-xl font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                {formatINR(billersCheck?.totalMonthSales ?? 0)}
              </span>
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {billersCheck?.totalMonthBills ?? 0} bills
              </span>
            </div>
          </Link>

          <Link
            href="/expenses"
            className="group rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] hover:ring-rose-500/30 transition-all flex flex-col justify-between min-h-[128px]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                  <Receipt className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">Expenses</h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Monthly &amp; daily spend
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {formatINR(data.monthlyExpensesTotal ?? currentLog?.totalExpenses ?? 0)}
              </span>
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Today: {formatINR(currentLog?.totalExpenses ?? 0)}
              </span>
            </div>
          </Link>

          <Link
            href="/payments"
            className="group rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] hover:ring-blue-500/30 transition-all flex flex-col justify-between min-h-[128px]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                  <ArrowLeftRight className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">Payments</h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Credit given &amp; received
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-xl font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                {creditsCheck?.credits?.length ?? 0} Parties
              </span>
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                View Ledger
              </span>
            </div>
          </Link>

          <Link
            href="/reconciliation/logs"
            className="group rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] hover:ring-amber-500/30 transition-all flex flex-col justify-between min-h-[128px]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                  <History className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    Daily Audit Logs
                  </h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Opening &amp; closing history
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-xl font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                {recentLogs.length} Recent
              </span>
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Check Discrepancies
              </span>
            </div>
          </Link>
        </motion.section>

        {/* Active Accounts & Liquidity */}
        <motion.section
          variants={itemVariants}
          className="lg:col-span-5 rounded-3xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07] flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-zinc-400" />
                <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  Accounts &amp; Liquidity
                </h2>
              </div>
              {accounts.length >= 2 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFromId(accounts[0]?._id || '');
                    setToId(accounts[1]?._id || '');
                    setTransferOpen(true);
                  }}
                >
                  Transfer
                </Button>
              )}
            </div>

            <div className="mt-3">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {formatINR(totalLiq)}
                </span>
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  {cashPct}% Cash
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${cashPct}%` }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20, delay: 0.1 }}
                  className="h-full rounded-full bg-emerald-500"
                />
              </div>
            </div>

            <div className="mt-4 space-y-2 max-h-[180px] overflow-y-auto pr-1">
              {accounts.length === 0 ? (
                <p className="text-xs text-zinc-400 py-4 text-center">No accounts configured yet.</p>
              ) : (
                accounts.map((acc) => (
                  <div
                    key={acc._id}
                    className="flex items-center justify-between rounded-2xl bg-canvas px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {acc.name}
                      </p>
                      <p className="text-[10px] text-zinc-400">{acc.type}</p>
                    </div>
                    <span className="text-xs font-bold tabular-nums text-zinc-950 dark:text-zinc-50 shrink-0 ml-2">
                      {formatINR(acc.balance)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </motion.section>
      </div>

      {/* Recent Day-End Activity */}
      {recentLogs.length > 0 && (
        <motion.section
          variants={itemVariants}
          className="rounded-3xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                Recent Day-End Registers
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Latest daily openings, sales, expenses &amp; closings
              </p>
            </div>
            <Link
              href="/reconciliation/logs"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
            >
              All Logs
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="space-y-2.5">
            {recentLogs.map((log) => {
              const hasDiff = (log.openingVariance ?? 0) !== 0 || (log.closingVariance ?? 0) !== 0;
              return (
                <Link
                  key={log._id || log.date}
                  href="/reconciliation/logs"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl bg-canvas px-4 py-3 hover:bg-muted/60 transition-colors"
                >
                  <div className="flex items-center justify-between sm:justify-start gap-3">
                    <span className="text-xs font-bold text-zinc-950 dark:text-zinc-50">
                      {formatDate(log.date, 'ddd, DD MMM')}
                    </span>
                    {getDayStatusBadge(log.dayStatus)}
                    {hasDiff && (
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        Variance
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 sm:flex sm:items-center gap-3 sm:gap-5 text-xs tabular-nums">
                    <div>
                      <span className="text-[10px] text-zinc-400 block sm:inline sm:mr-1.5">
                        Sales
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        +{formatINR(log.totalSales)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-400 block sm:inline sm:mr-1.5">
                        Expenses
                      </span>
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        -{formatINR(log.totalExpenses)}
                      </span>
                    </div>
                    <div className="text-right sm:text-left">
                      <span className="text-[10px] text-zinc-400 block sm:inline sm:mr-1.5">
                        {log.isClosed ? 'Closed' : 'Expected'}
                      </span>
                      <span className="font-bold text-zinc-950 dark:text-zinc-50">
                        {formatINR(log.isClosed ? log.closingCash ?? 0 : log.expectedClosingCash)}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* Smart Onboarding Checklist (only when not dismissed and incomplete) */}
      {!checklistDismissed && completedSteps < checklistSteps.length && (
        <motion.div
          variants={itemVariants}
          className="rounded-3xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]"
        >
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                Store Setup Checklist
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {completedSteps} of {checklistSteps.length} completed
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('cashbook_checklist_dismissed', '1');
                setChecklistDismissed(true);
              }}
              aria-label="Dismiss setup checklist"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-muted hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden mb-4">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${(completedSteps / checklistSteps.length) * 100}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              className="h-full rounded-full bg-emerald-500"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {checklistSteps.map((step) => (
              <Link
                key={step.id}
                href={step.href}
                className="flex items-center gap-3 rounded-2xl bg-canvas px-4 py-3 hover:bg-muted/70 transition-colors"
              >
                {step.done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-zinc-400 shrink-0" />
                )}
                <span
                  className={`text-xs font-medium ${
                    step.done
                      ? 'text-zinc-400 line-through'
                      : 'text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {step.label}
                </span>
              </Link>
            ))}
          </div>
        </motion.div>
      )}

      <Modal
        isOpen={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Funds"
        subtitle="Move money between cash drawer and bank accounts"
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTransferError(null);
            if (fromId === toId) {
              setTransferError('Source and destination accounts must be different');
              return;
            }
            const amt = Number(amount);
            if (!amount || isNaN(amt) || amt <= 0) {
              setAmountError('Enter a valid amount greater than ₹0');
              return;
            }
            setAmountError(undefined);
            transferMutation.mutate(
              {
                fromAccountId: fromId,
                toAccountId: toId,
                amount: amt,
                remarks: remarks || undefined,
              },
              {
                onError: (err) => setTransferError(err instanceof Error ? err.message : 'Transfer failed'),
              }
            );
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={transferError} />
          <Select
            label="From Account"
            value={fromId}
            onChange={(e) => setFromId(e.target.value)}
            options={accountOptions}
          />
          <Select
            label="To Account"
            value={toId}
            onChange={(e) => setToId(e.target.value)}
            options={accountOptions}
          />
          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="1"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (amountError) setAmountError(undefined);
            }}
            error={amountError}
          />
          <Input
            label="Remarks (optional)"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g., Bank deposit"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={transferMutation.isPending}>
              Confirm Transfer
            </Button>
          </div>
        </form>
      </Modal>
    </motion.div>
  );
}
