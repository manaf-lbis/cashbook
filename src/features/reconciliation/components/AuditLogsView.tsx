'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  ArrowLeft,
  Calendar,
  Building2,
  Wallet,
  Banknote,
  Layers,
  Clock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatINR, getTodayISTClient } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { DiscrepancyInfo } from './DiscrepancyInfo';

dayjs.extend(utc);
dayjs.extend(timezone);
const IST = 'Asia/Kolkata';

type SplitCategory = 'BANK' | 'WALLET' | 'HAND' | 'OTHER';
type DayLifecycleStatus = 'NOT_OPENED' | 'DAY_OPENED' | 'CLOSED' | 'NOT_CLOSED';

interface SplitUpItem {
  category: SplitCategory;
  label: string;
  amount: number;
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
  openingSplitItems: SplitUpItem[];
  openingBalance: number;
  expectedOpeningBalance?: number;
  openingVariance?: number;
  closingSplitItems: SplitUpItem[];
  expectedClosingCash: number;
  variance?: number;
  paymentsBookTotal?: number;
  myMoney?: number;
  overrideNotes?: string;
  totalSales: number;
  paymentsGiven: number;
  paymentsGot: number;
  paymentsNet: number;
  totalExpenses: number;
  closingCash: number;
}

function StatusPill({ status }: { status: DayLifecycleStatus }) {
  if (status === 'CLOSED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
        <CheckCircle2 className="h-3 w-3 text-emerald-500" />
        Closed
      </span>
    );
  }
  if (status === 'DAY_OPENED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
        <Unlock className="h-3 w-3" />
        Opened
      </span>
    );
  }
  if (status === 'NOT_CLOSED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
        <AlertTriangle className="h-3 w-3" />
        Not Closed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
      <Clock className="h-3 w-3" />
      Not Opened
    </span>
  );
}

const CAT_ICON: Record<SplitCategory, React.ReactNode> = {
  BANK: <Building2 className="h-3.5 w-3.5 text-sky-500" />,
  WALLET: <Wallet className="h-3.5 w-3.5 text-amber-500" />,
  HAND: <Banknote className="h-3.5 w-3.5 text-emerald-500" />,
  OTHER: <Layers className="h-3.5 w-3.5 text-zinc-400" />,
};

function formatDiff(val: number) {
  return `${val >= 0 ? '+' : '-'}${formatINR(Math.abs(val))}`;
}

export function AuditLogsView() {
  const [todayStr, setTodayStr] = useState<string>('');
  const [filter, setFilter] = useState<'ALL' | DayLifecycleStatus>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [selectedLogId, setSelectedLogId] = useState<string>('');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  useEffect(() => {
    setTodayStr(getTodayISTClient());
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['reconciliation', 'logs-page', todayStr],
    enabled: !!todayStr,
    queryFn: () =>
      apiClient.get<{ history: DailyLogItem[] }>(
        `/api/v1/reconciliation?date=${todayStr}&days=60`
      ),
  });

  const filteredLogs = useMemo(() => {
    let list = data?.history || [];
    if (filter !== 'ALL') {
      list = list.filter((l) => l.dayStatus === filter);
    }
    if (dateFilter) {
      list = list.filter((l) => l.date === dateFilter);
    }
    return list;
  }, [data?.history, filter, dateFilter]);

  useEffect(() => {
    if (filteredLogs.length > 0 && !filteredLogs.some((l) => l._id === selectedLogId)) {
      setSelectedLogId(filteredLogs[0]._id);
    }
  }, [filteredLogs, selectedLogId]);

  const counts = useMemo(() => {
    const list = data?.history || [];
    return {
      total: list.length,
      closed: list.filter((l) => l.dayStatus === 'CLOSED').length,
      opened: list.filter((l) => l.dayStatus === 'DAY_OPENED').length,
      notClosed: list.filter((l) => l.dayStatus === 'NOT_CLOSED').length,
    };
  }, [data?.history]);

  if (!todayStr || isLoading || !data) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  const activeLog = filteredLogs.find((l) => l._id === selectedLogId) || filteredLogs[0] || null;

  const activeExpectedCash = activeLog
    ? activeLog.expectedClosingCash ??
      activeLog.openingBalance +
        activeLog.totalSales +
        (activeLog.paymentsNet || 0) -
        activeLog.totalExpenses
    : 0;

  const hasOpenDiff =
    !!activeLog &&
    activeLog.isOpened &&
    activeLog.openingVariance !== undefined &&
    activeLog.openingVariance !== 0;

  const hasCloseDiff =
    !!activeLog &&
    activeLog.isClosed &&
    activeLog.variance !== undefined &&
    activeLog.variance !== 0;

  const openTooltip =
    activeLog && hasOpenDiff
      ? `Opening was ${activeLog.openingVariance! > 0 ? 'excess' : 'short'} by ${formatINR(
          Math.abs(activeLog.openingVariance!)
        )} (Expected ${formatINR(activeLog.expectedOpeningBalance || 0)}, Opened ${formatINR(
          activeLog.openingBalance
        )})`
      : '';

  const closeTooltip =
    activeLog && hasCloseDiff
      ? `Closing was ${activeLog.variance! > 0 ? 'excess' : 'short'} by ${formatINR(
          Math.abs(activeLog.variance!)
        )} (Expected ${formatINR(activeExpectedCash)}, Counted ${formatINR(
          activeLog.closingCash
        )})`
      : '';

  return (
    <div className="max-w-6xl mx-auto space-y-4 pb-20 lg:pb-6">
      {/* Sticky Header */}
      <div className="sticky top-14 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-canvas/90 backdrop-blur-xl border-b border-zinc-200/50 dark:border-zinc-800/50 space-y-2.5 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {mobileShowDetail ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setMobileShowDetail(false)}
              className="lg:hidden whitespace-nowrap px-2"
            >
              <ArrowLeft className="h-4 w-4" />
              All Days
            </Button>
          ) : (
            <Link href="/reconciliation" className="shrink-0">
              <Button size="sm" variant="ghost" className="whitespace-nowrap px-2">
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Cash-End</span>
              </Button>
            </Link>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap">
              Daily Audit Logs
            </h1>
            <Badge variant="neutral">
              {filteredLogs.length} {filteredLogs.length === 1 ? 'day' : 'days'}
            </Badge>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 lg:pb-0">
          <input
            type="date"
            aria-label="Filter logs by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="shrink-0 h-8 rounded-xl bg-surface px-2.5 text-xs font-mono text-zinc-900 dark:text-zinc-100 ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] focus:outline-none cursor-pointer"
          />
          {dateFilter && (
            <Button size="sm" variant="ghost" onClick={() => setDateFilter('')} className="shrink-0">
              Clear
            </Button>
          )}
          {(
            [
              { id: 'ALL', label: `All (${counts.total})` },
              { id: 'CLOSED', label: `Closed (${counts.closed})` },
              { id: 'DAY_OPENED', label: `Opened (${counts.opened})` },
              { id: 'NOT_CLOSED', label: `Not Closed (${counts.notClosed})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                filter === pill.id
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-surface text-zinc-600 dark:text-zinc-300 hover:bg-muted'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="rounded-3xl bg-surface p-10 shadow-sm">
          <EmptyState
            icon={<Calendar className="h-5 w-5" />}
            title="No daily audit logs found"
            description="No logs match your selected status or date filter."
            action={
              filter !== 'ALL' || dateFilter ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setFilter('ALL');
                    setDateFilter('');
                  }}
                >
                  Reset Filters
                </Button>
              ) : (
                <Link href="/reconciliation/open">
                  <Button size="sm">Open Today</Button>
                </Link>
              )
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT MASTER LIST */}
          <div
            className={`${
              mobileShowDetail ? 'hidden lg:block' : 'block'
            } lg:col-span-5 rounded-3xl bg-surface shadow-sm ring-1 ring-zinc-950/[0.04] dark:ring-white/[0.06] overflow-hidden`}
          >
            <div className="px-4 py-3 border-b border-zinc-200/50 dark:border-zinc-800/50 text-xs font-semibold text-zinc-500">
              Select a day to view audit statement
            </div>
            <div>
              {filteredLogs.map((row) => {
                const selected = activeLog?._id === row._id;
                const d = dayjs.tz(row.date, IST);
                const isToday = row.date === todayStr;
                const hasDiff =
                  (row.isClosed && row.variance !== undefined && row.variance !== 0) ||
                  (row.isOpened && row.openingVariance !== undefined && row.openingVariance !== 0);

                return (
                  <button
                    key={row._id}
                    type="button"
                    onClick={() => {
                      setSelectedLogId(row._id);
                      setMobileShowDetail(true);
                    }}
                    className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left border-b border-zinc-200/50 dark:border-zinc-800/50 last:border-b-0 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-emerald-500/10 dark:bg-emerald-500/15'
                        : 'hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-2xl bg-canvas font-mono">
                        <span className="text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-400 leading-none">
                          {d.format('MMM')}
                        </span>
                        <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50 leading-tight">
                          {d.format('DD')}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate block">
                          {isToday ? `Today, ${d.format('DD MMM')}` : d.format('ddd, DD MMM YYYY')}
                        </span>
                        <div className="mt-1 flex items-center gap-1.5">
                          <StatusPill status={row.dayStatus} />
                          {hasDiff && (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-right">
                      <div>
                        <p className="text-[10px] text-zinc-400">
                          {row.isClosed ? 'Closed' : 'Closing'}
                        </p>
                        <p className="font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
                          {formatINR(row.closingCash)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-zinc-400 lg:hidden" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT DETAIL PANEL */}
          {activeLog && (
            <div
              className={`${
                mobileShowDetail ? 'block' : 'hidden lg:block'
              } lg:col-span-7 space-y-4`}
            >
              <div className="rounded-3xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.04] dark:ring-white/[0.06] space-y-5">
                {/* Statement Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-zinc-200/50 dark:border-zinc-800/50">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50">
                        {dayjs.tz(activeLog.date, IST).format('dddd, DD MMM YYYY')}
                      </h2>
                      <StatusPill status={activeLog.dayStatus} />
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {activeLog.openedAt
                        ? `Opened at ${dayjs(activeLog.openedAt).tz(IST).format('hh:mm A')}`
                        : 'Not opened'}
                      {' · '}
                      {activeLog.closedAt
                        ? `Closed at ${dayjs(activeLog.closedAt).tz(IST).format('hh:mm A')}`
                        : activeLog.dayStatus === 'NOT_CLOSED'
                        ? 'Missed 11:59 PM closing'
                        : 'Not closed yet'}
                    </p>
                  </div>
                  <span className="rounded-xl bg-canvas px-2.5 py-1 font-mono text-xs text-zinc-500">
                    {activeLog.logId}
                  </span>
                </div>

                {/* Step-by-Step Cash Statement (Warning icon right near amounts on click) */}
                <div className="rounded-2xl bg-canvas p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-zinc-600 dark:text-zinc-400">Opening balance</span>
                    <div className="flex items-center gap-1.5">
                      {hasOpenDiff && <DiscrepancyInfo message={openTooltip} align="right" />}
                      <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
                        {formatINR(activeLog.openingBalance)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-zinc-600 dark:text-zinc-400">+ Daybook sales</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      +{formatINR(activeLog.totalSales)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      ± Today payments (Got − Gave)
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        (activeLog.paymentsNet || 0) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatDiff(activeLog.paymentsNet || 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-zinc-600 dark:text-zinc-400">− Day expenses</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      -{formatINR(activeLog.totalExpenses)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800/70">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Expected cash
                    </span>
                    <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
                      {formatINR(activeExpectedCash)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70">
                    <span className="font-bold text-zinc-950 dark:text-zinc-50">
                      {activeLog.isClosed ? 'Counted closing cash' : 'Current closing cash'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {hasCloseDiff && <DiscrepancyInfo message={closeTooltip} align="right" />}
                      <span className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatINR(activeLog.closingCash)}
                      </span>
                    </div>
                  </div>

                  {/* MY MONEY — Shown ONLY AFTER Day Closing */}
                  {activeLog.isClosed && activeLog.myMoney !== undefined && (
                    <div className="mt-2 pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-emerald-700 dark:text-emerald-300">
                          My Money
                        </span>
                        <p className="text-[11px] text-zinc-500">
                          Closing ({formatINR(activeLog.closingCash)})
                          {activeLog.paymentsBookTotal
                            ? activeLog.paymentsBookTotal > 0
                              ? ` − Payments Book (${formatINR(activeLog.paymentsBookTotal)})`
                              : ` + Payments Book (${formatINR(Math.abs(activeLog.paymentsBookTotal))})`
                            : ' · Payments Book ₹0'}
                        </p>
                      </div>
                      <span className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatINR(activeLog.myMoney)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Account Split-Up Comparison */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-canvas p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">
                        Opening Accounts
                      </span>
                      <div className="flex items-center gap-1.5">
                        {hasOpenDiff && <DiscrepancyInfo message={openTooltip} align="right" />}
                        <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50">
                          {formatINR(activeLog.openingBalance)}
                        </span>
                      </div>
                    </div>
                    {activeLog.openingSplitItems.length === 0 ? (
                      <p className="text-xs text-zinc-400">No split recorded.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {activeLog.openingSplitItems.map((item, i) => (
                          <div
                            key={`open-${item.label}-${i}`}
                            className="flex items-center justify-between rounded-xl bg-surface px-3 py-2 text-xs"
                          >
                            <span className="inline-flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
                              {CAT_ICON[item.category]}
                              {item.label}
                            </span>
                            <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50">
                              {formatINR(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-canvas p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">
                        Closing Accounts
                      </span>
                      <div className="flex items-center gap-1.5">
                        {hasCloseDiff && <DiscrepancyInfo message={closeTooltip} align="right" />}
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {formatINR(activeLog.closingCash)}
                        </span>
                      </div>
                    </div>
                    {!activeLog.isClosed ? (
                      <p className="text-xs text-zinc-400">
                        {activeLog.dayStatus === 'NOT_CLOSED'
                          ? 'Day was not closed before 11:59 PM.'
                          : 'Pending Day Close.'}
                      </p>
                    ) : activeLog.closingSplitItems.length === 0 ? (
                      <p className="text-xs text-zinc-400">No split recorded.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {activeLog.closingSplitItems.map((item, i) => (
                          <div
                            key={`close-${item.label}-${i}`}
                            className="flex items-center justify-between rounded-xl bg-surface px-3 py-2 text-xs"
                          >
                            <span className="inline-flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
                              {CAT_ICON[item.category]}
                              {item.label}
                            </span>
                            <span className="font-mono font-bold text-zinc-950 dark:text-zinc-50">
                              {formatINR(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {activeLog.overrideNotes && (
                  <p className="text-xs text-zinc-500">
                    Notes:{' '}
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {activeLog.overrideNotes}
                    </span>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
