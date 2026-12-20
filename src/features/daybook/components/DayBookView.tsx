'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient, keepPreviousData, type InfiniteData } from '@tanstack/react-query';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  BookOpen,
  Plus,
  UserPlus,
  Search,
  Lock,
  Eye,
  Calendar,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  History,
} from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatINR, getCurrentMonthISTClient, getTodayISTClient } from '@/lib/format';
import { useToast, useConfirm } from '@/components/providers/Providers';
import { useNetworkSync } from '@/components/providers/NetworkSyncProvider';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { useScrollActiveMonth } from '@/hooks/useScrollActiveMonth';
import { useMobileTabHistory } from '@/hooks/useMobileTabHistory';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { PageSkeleton } from '@/components/ui/Skeleton';

dayjs.extend(utc);
dayjs.extend(timezone);
const IST = 'Asia/Kolkata';
const PAGE_SIZE = 40;

interface MonthItem {
  monthKey: string;
  monthName: string;
  year: number;
  label: string;
  shortLabel: string;
  status: 'LOCKED' | 'ACTIVE' | 'VIEW_ONLY';
  isCurrent: boolean;
  totalSales: number;
  totalBills: number;
}

interface BillerItem {
  _id: string;
  name: string;
  phone?: string;
  role: string;
  monthSales: number;
  monthBills: number;
}

interface EditLogItem {
  editedAt: string;
  previousAmount: number;
  newAmount: number;
  previousRemarks?: string;
  newRemarks?: string;
  previousCustomerName?: string;
  newCustomerName?: string;
  previousBillNumber?: string;
  newBillNumber?: string;
  reason?: string;
}

interface DayBookEntryItem {
  _id: string;
  amount: number;
  paymentMode: 'CASH' | 'BANK' | 'UPI';
  date: string;
  billNumber?: string;
  customerName?: string;
  remarks?: string;
  isEdited?: boolean;
  editLogs?: EditLogItem[];
  isDeleted?: boolean;
  isReconciled?: boolean;
  afterClosing?: boolean;
}

interface BillerEntriesPage {
  biller: BillerItem;
  entries: DayBookEntryItem[];
  totalCount: number;
  hasMore: boolean;
}

const AVATAR_COLORS = [
  'bg-pink-50 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300',
  'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
];

function getAvatarColor(name: string) {
  const code = name.charCodeAt(0) || 0;
  return AVATAR_COLORS[code % AVATAR_COLORS.length];
}

export function DayBookView() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const confirmDialog = useConfirm();
  const { isOnline, enqueueMutation } = useNetworkSync();
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const currentMonth = getCurrentMonthISTClient();
  const currentYear = Number(currentMonth.split('-')[0]);

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [monthKey, setMonthKey] = useState(currentMonth);
  const [selectedBillerId, setSelectedBillerId] = useState<string>('');
  const [mobileTab, setMobileTab] = useMobileTabHistory<'months' | 'billers' | 'ledger'>('ledger');

  const [billerSearch, setBillerSearch] = useState('');
  const [billerFilter, setBillerFilter] = useState<'ALL' | 'WITH_SALES'>('ALL');
  const [billerSort, setBillerSort] = useState<'HIGH' | 'LOW' | 'NAME'>('HIGH');

  const [addSaleOpen, setAddSaleOpen] = useState(false);
  const [morphingEntryId, setMorphingEntryId] = useState<string | null>(null);
  const ledgerScrollRef = useRef<HTMLDivElement | null>(null);
  const [addBillerOpen, setAddBillerOpen] = useState(false);
  const [editEntry, setEditEntry] = useState<DayBookEntryItem | null>(null);
  const [viewLogsEntry, setViewLogsEntry] = useState<DayBookEntryItem | null>(null);

  const [saleAmount, setSaleAmount] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [remarks, setRemarks] = useState('');

  const [billerName, setBillerName] = useState('');
  const [billerPhone, setBillerPhone] = useState('');
  const [billerRole, setBillerRole] = useState('Cashier');

  const [editAmount, setEditAmount] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editNote, setEditNote] = useState('');

  const { data: months = [] } = useQuery({
    queryKey: ['daybook', 'months', selectedYear],
    queryFn: () => apiClient.get<MonthItem[]>(`/api/v1/daybook/months?year=${selectedYear}`),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (months.length === 0) return;
    if (months.some((m) => m.monthKey === monthKey)) return;
    const preferred =
      months.find((m) => m.isCurrent) ||
      months.find((m) => m.status !== 'LOCKED') ||
      months[0];
    if (preferred && preferred.status !== 'LOCKED') {
      setMonthKey(preferred.monthKey);
    }
  }, [months, monthKey]);

  const { data: billersData, isLoading } = useQuery({
    queryKey: ['daybook', 'billers', monthKey],
    queryFn: () =>
      apiClient.get<{
        monthKey: string;
        monthStatus: 'LOCKED' | 'ACTIVE' | 'VIEW_ONLY';
        totalMonthSales: number;
        totalMonthBills: number;
        billers: BillerItem[];
      }>(`/api/v1/daybook/billers?monthKey=${monthKey}`),
    placeholderData: keepPreviousData,
  });

  const monthListRef = useScrollActiveMonth(
    monthKey,
    months.length,
    !isLoading && !!billersData,
    mobileTab
  );

  const filteredBillers = useMemo(() => {
    const list = billersData?.billers || [];
    return list
      .filter((b) => {
        if (billerFilter === 'WITH_SALES' && b.monthSales <= 0) return false;
        if (billerSearch.trim()) {
          const q = billerSearch.toLowerCase();
          return (
            b.name.toLowerCase().includes(q) ||
            (b.phone && b.phone.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (billerSort === 'HIGH') return b.monthSales - a.monthSales;
        if (billerSort === 'LOW') return a.monthSales - b.monthSales;
        return a.name.localeCompare(b.name);
      });
  }, [billersData, billerFilter, billerSearch, billerSort]);

  useEffect(() => {
    if (filteredBillers.length > 0 && !filteredBillers.some((b) => b._id === selectedBillerId)) {
      setSelectedBillerId(filteredBillers[0]._id);
    }
  }, [filteredBillers, selectedBillerId]);

  const {
    data: entriesPages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['daybook', 'entries', selectedBillerId, monthKey],
    enabled: !!selectedBillerId,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      apiClient.get<BillerEntriesPage>(
        `/api/v1/daybook/billers/${selectedBillerId}/entries?monthKey=${monthKey}&limit=${PAGE_SIZE}&skip=${pageParam}`
      ),
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((sum, p) => sum + p.entries.length, 0);
    },
  });

  const loadMoreEntries = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const entriesSentinelRef = useInfiniteScroll(
    loadMoreEntries,
    !!hasNextPage,
    isFetchingNextPage,
    ledgerScrollRef,
    `${mobileTab}-${selectedBillerId}-${monthKey}`
  );

  const addSaleMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient.post('/api/v1/daybook/entries', payload),
    onMutate: async (payload) => {
      const entriesKey = ['daybook', 'entries', selectedBillerId, monthKey];
      await queryClient.cancelQueries({ queryKey: entriesKey });
      const previousEntries = queryClient.getQueryData<InfiniteData<BillerEntriesPage>>(entriesKey);

      const amountNum = Number(payload.amount || 0);
      const optId = `opt-${Date.now()}`;
      const optimisticEntry: DayBookEntryItem = {
        _id: optId,
        amount: amountNum,
        paymentMode: 'CASH',
        date: new Date().toISOString(),
        billNumber: (payload.billNumber as string) || undefined,
        customerName: (payload.customerName as string) || undefined,
        remarks: (payload.remarks as string) || undefined,
        isEdited: false,
        isDeleted: false,
        isReconciled: false,
      };

      setMorphingEntryId(optId);
      ledgerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

      setTimeout(() => {
        setMorphingEntryId((prev) => (prev === optId ? null : prev));
      }, 1400);

      queryClient.setQueryData<InfiniteData<BillerEntriesPage>>(entriesKey, (old) => {
        if (!old || old.pages.length === 0) return old;
        const [first, ...rest] = old.pages;
        return {
          ...old,
          pages: [
            {
              ...first,
              entries: [optimisticEntry, ...first.entries],
              totalCount: first.totalCount + 1,
            },
            ...rest,
          ],
        };
      });

      setAddSaleOpen(false);
      setSaleAmount('');
      setBillNumber('');
      setCustomerName('');
      setRemarks('');

      return { previousEntries, entriesKey };
    },
    onSuccess: () => {
      showToast('Sale recorded');
    },
    onError: (err, _vars, context) => {
      if (context?.previousEntries) {
        queryClient.setQueryData(context.entriesKey, context.previousEntries);
      }
      setMorphingEntryId(null);
      showToast(err instanceof Error ? err.message : 'Failed to record sale', 'error');
    },
    onSettled: () => {
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['daybook'] });
      }, 580);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const addBillerMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient.post('/api/v1/daybook/billers', payload),
    onSuccess: () => {
      showToast('Billing person added');
      queryClient.invalidateQueries({ queryKey: ['daybook', 'billers'] });
      setAddBillerOpen(false);
      setBillerName('');
      setBillerPhone('');
    },
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'Failed to add biller', 'error'),
  });

  const updateSaleMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiClient.patch(`/api/v1/daybook/entries/${id}`, payload),
    onMutate: async ({ id, payload }) => {
      const entriesKey = ['daybook', 'entries', selectedBillerId, monthKey];
      await queryClient.cancelQueries({ queryKey: entriesKey });
      const previousEntries = queryClient.getQueryData<InfiniteData<BillerEntriesPage>>(entriesKey);

      queryClient.setQueryData<InfiniteData<BillerEntriesPage>>(entriesKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            entries: page.entries.map((entry) =>
              entry._id === id
                ? {
                    ...entry,
                    amount: payload.amount !== undefined ? Number(payload.amount) : entry.amount,
                    remarks: payload.remarks !== undefined ? (payload.remarks as string) : entry.remarks,
                    isEdited: true,
                  }
                : entry
            ),
          })),
        };
      });

      setEditEntry(null);
      return { previousEntries, entriesKey };
    },
    onSuccess: () => {
      showToast('Sale entry updated');
    },
    onError: (err, _vars, context) => {
      if (context?.previousEntries) {
        queryClient.setQueryData(context.entriesKey, context.previousEntries);
      }
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['daybook'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const deleteSaleMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/v1/daybook/entries/${id}`),
    onMutate: async (id) => {
      const entriesKey = ['daybook', 'entries', selectedBillerId, monthKey];
      await queryClient.cancelQueries({ queryKey: entriesKey });
      const previousEntries = queryClient.getQueryData<InfiniteData<BillerEntriesPage>>(entriesKey);

      queryClient.setQueryData<InfiniteData<BillerEntriesPage>>(entriesKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            entries: page.entries.map((entry) =>
              entry._id === id ? { ...entry, isDeleted: true } : entry
            ),
          })),
        };
      });

      return { previousEntries, entriesKey };
    },
    onSuccess: () => {
      showToast('Sale entry cancelled');
    },
    onError: (err, _vars, context) => {
      if (context?.previousEntries) {
        queryClient.setQueryData(context.entriesKey, context.previousEntries);
      }
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['daybook'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  // Keyboard shortcut: 'N' to open Record Sale when active month is editable
  useEffect(() => {
    const canRecord = billersData?.monthStatus === 'ACTIVE' && !!selectedBillerId;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === 'n' || e.key === 'N') && canRecord) {
        e.preventDefault();
        setFormErrors({});
        setApiError(null);
        setAddSaleOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [billersData?.monthStatus, selectedBillerId]);

  const allEntries = useMemo(
    () => entriesPages?.pages.flatMap((p) => p.entries) || [],
    [entriesPages]
  );

  const groupedDays = useMemo(() => {
    const todayStr = getTodayISTClient();
    const yesterdayStr = dayjs.tz(todayStr, IST).subtract(1, 'day').format('YYYY-MM-DD');

    const map = new Map<
      string,
      { dateStr: string; label: string; total: number; activeCount: number; items: DayBookEntryItem[] }
    >();

    for (const item of allEntries) {
      const dStr = dayjs(item.date).tz(IST).format('YYYY-MM-DD');
      if (!map.has(dStr)) {
        const formatted = dayjs.tz(dStr, IST).format('DD MMM YYYY');
        const label =
          dStr === todayStr
            ? `Today, ${formatted}`
            : dStr === yesterdayStr
            ? `Yesterday, ${formatted}`
            : dayjs.tz(dStr, IST).format('ddd, DD MMM YYYY');
        map.set(dStr, { dateStr: dStr, label, total: 0, activeCount: 0, items: [] });
      }
      const group = map.get(dStr)!;
      group.items.push(item);
      if (!item.isDeleted) {
        group.total += item.amount;
        group.activeCount += 1;
      }
    }

    return Array.from(map.values());
  }, [allEntries]);

  if (isLoading || !billersData) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  const activeMonth = months.find((m) => m.monthKey === monthKey);
  const selectedBiller =
    filteredBillers.find((b) => b._id === selectedBillerId) || billersData.billers[0];
  const isEditable = billersData.monthStatus === 'ACTIVE';

  return (
    <LayoutGroup>
    <div className="flex-1 flex flex-col min-h-0 bg-canvas px-0 lg:px-4 lg:pb-4">
      {/* Mobile Segmented Control + Always-Visible Create Button */}
      <div className="lg:hidden shrink-0 sticky top-0 z-20 bg-surface px-3 py-2 flex items-center gap-2 border-b border-zinc-200/50 dark:border-zinc-800/50">
        <div className="flex-1 grid grid-cols-3 rounded-2xl bg-muted p-1 gap-1">
          {(['months', 'billers', 'ledger'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setMobileTab(tab)}
              className="relative min-h-[34px] rounded-xl text-xs font-semibold capitalize cursor-pointer"
            >
              {mobileTab === tab && (
                <motion.div
                  layoutId="daybook-mobile-tab"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-surface shadow-sm"
                />
              )}
              <span
                className={`relative z-10 ${
                  mobileTab === tab ? 'text-zinc-950 dark:text-zinc-50' : 'text-zinc-500'
                }`}
              >
                {tab}
              </span>
            </button>
          ))}
        </div>
        {isEditable && selectedBiller && (
          <Button
            size="sm"
            onClick={() => {
              setFormErrors({});
              setApiError(null);
              setAddSaleOpen(true);
            }}
            className="shrink-0 h-[38px] px-3 rounded-xl"
          >
            <Plus className="h-3.5 w-3.5" />
            Sale
          </Button>
        )}
      </div>

      {/* 3-Pane Floating App Layout */}
      <div className="flex-1 flex gap-3 min-h-0 overflow-hidden">
        {/* PANE 1: Left Scrollable Monthly Calendar with Year Picker */}
        <section
          className={`${
            mobileTab === 'months' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex lg:flex-none flex-col w-full lg:w-60 shrink-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          <div className="shrink-0 sticky top-0 z-10 bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">Day Book</h1>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Monthly Ledger</p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-canvas p-1.5">
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                aria-label="Previous year"
                onClick={() => setSelectedYear((y) => y - 1)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-surface hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </motion.button>
              <select
                aria-label="Select year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="bg-transparent font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50 focus:outline-none cursor-pointer text-center"
              >
                {[currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                  <option key={yr} value={yr} className="bg-surface">
                    {yr}
                  </option>
                ))}
              </select>
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                aria-label="Next year"
                onClick={() => setSelectedYear((y) => y + 1)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-surface hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </motion.button>
            </div>
          </div>

          <div
            ref={monthListRef}
            className="flex-1 overflow-y-auto overscroll-contain snap-y snap-mandatory px-2.5 pb-3 space-y-1.5"
          >
            {months.map((m) => {
              const selected = m.monthKey === monthKey;
              return (
                <motion.button
                  key={m.monthKey}
                  data-month-key={m.monthKey}
                  whileTap={m.status !== 'LOCKED' ? { scale: 0.97 } : undefined}
                  type="button"
                  onClick={() => {
                    if (m.status === 'LOCKED') return;
                    setMonthKey(m.monthKey);
                    setMobileTab('billers');
                  }}
                  disabled={m.status === 'LOCKED'}
                  className={`relative snap-start w-full rounded-2xl px-3.5 py-3 text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    selected ? '' : 'hover:bg-canvas/80'
                  }`}
                >
                  {selected && (
                    <motion.div
                      layoutId="daybook-month-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15"
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        selected
                          ? 'text-emerald-900 dark:text-emerald-200'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {m.monthName}
                    </span>
                    {m.status === 'ACTIVE' ? (
                      <Badge variant="success">Active</Badge>
                    ) : m.status === 'VIEW_ONLY' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400">
                        <Eye className="h-2.5 w-2.5" /> View
                      </span>
                    ) : (
                      <Lock className="h-3 w-3 text-zinc-400" />
                    )}
                  </div>
                  <div className="relative z-10 mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400 font-mono">{m.year}</span>
                    <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                      {formatINR(m.totalSales)}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* PANE 2: Billers */}
        <section
          className={`${
            mobileTab === 'billers' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex lg:flex-none flex-col w-full lg:w-80 shrink-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          <div className="shrink-0 sticky top-0 z-10 bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {activeMonth?.label || monthKey}
                </h2>
                <Badge variant={isEditable ? 'success' : 'neutral'}>
                  {billersData.monthStatus === 'ACTIVE' ? 'Active' : 'View'}
                </Badge>
              </div>
              <span className="text-[11px] text-zinc-400 font-mono">
                {billersData.totalMonthBills} bills
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-canvas px-4 py-3">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Month Sales
              </span>
              <RollingNumber
                value={billersData.totalMonthSales}
                className="text-base font-bold text-emerald-600 dark:text-emerald-400"
              />
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search biller..."
                value={billerSearch}
                onChange={(e) => setBillerSearch(e.target.value)}
                className="w-full h-9 rounded-xl bg-canvas pl-9 pr-3 text-xs text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <select
                value={billerFilter}
                onChange={(e) => setBillerFilter(e.target.value as 'ALL' | 'WITH_SALES')}
                className="rounded-xl bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Billers</option>
                <option value="WITH_SALES">With Sales</option>
              </select>
              <select
                value={billerSort}
                onChange={(e) => setBillerSort(e.target.value as 'HIGH' | 'LOW' | 'NAME')}
                className="rounded-xl bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 focus:outline-none cursor-pointer"
              >
                <option value="HIGH">Highest Sales</option>
                <option value="LOW">Lowest Sales</option>
                <option value="NAME">Name A–Z</option>
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2 space-y-1.5">
            {filteredBillers.length === 0 ? (
              billersData.billers.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<UserPlus className="h-5 w-5" />}
                    title="No billing persons yet"
                    description="Add your first counter or cashier to start recording daily sales."
                    action={
                      <Button size="sm" onClick={() => setAddBillerOpen(true)}>
                        <UserPlus className="h-3.5 w-3.5" />
                        Add First Biller
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="p-4">
                  <EmptyState
                    icon={<Search className="h-5 w-5" />}
                    title="No matching billers"
                    description={`No biller matched "${billerSearch || billerFilter}".`}
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setBillerSearch('');
                          setBillerFilter('ALL');
                        }}
                      >
                        Clear Filters
                      </Button>
                    }
                  />
                </div>
              )
            ) : (
              filteredBillers.map((b) => {
              const selected = b._id === selectedBiller?._id;
              return (
                <motion.button
                  key={b._id}
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => {
                    setSelectedBillerId(b._id);
                    setMobileTab('ledger');
                  }}
                  className={`relative w-full rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    selected ? '' : 'hover:bg-canvas/80'
                  }`}
                >
                  {selected && (
                    <motion.div
                      layoutId="daybook-biller-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15"
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold uppercase ${getAvatarColor(
                        b.name
                      )}`}
                    >
                      {b.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-zinc-950 dark:text-zinc-50">
                        {b.name}
                      </p>
                      <p className="truncate text-[11px] text-zinc-400">{b.role}</p>
                    </div>
                  </div>
                  <div className="relative z-10 text-right shrink-0">
                    <p className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatINR(b.monthSales)}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono">{b.monthBills} bills</p>
                  </div>
                </motion.button>
              );
            })
            )}
          </div>

          <div className="p-3 space-y-2">
            {isEditable && (
              <Button className="w-full" onClick={() => setAddSaleOpen(true)}>
                <Plus className="h-4 w-4" />
                Record Sale
              </Button>
            )}
            <Button variant="secondary" className="w-full" onClick={() => setAddBillerOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Add Biller
            </Button>
          </div>
        </section>

        {/* PANE 3: Infinite-Scroll Floating Entry Cards (Zero Lines) */}
        <section
          className={`${
            mobileTab === 'ledger' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex flex-col flex-1 min-w-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          {selectedBiller ? (
            <>
              <div className="shrink-0 sticky top-0 z-10 px-3.5 sm:px-5 py-2.5 sm:py-3.5 flex items-center justify-between gap-3 bg-surface">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div
                    className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full text-xs sm:text-sm font-bold uppercase ${getAvatarColor(
                      selectedBiller.name
                    )}`}
                  >
                    {selectedBiller.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <h2 className="truncate text-sm sm:text-base font-bold text-zinc-950 dark:text-zinc-50">
                        {selectedBiller.name}
                      </h2>
                      <Badge variant={isEditable ? 'success' : 'neutral'}>
                        {isEditable ? 'Active' : 'View'}
                      </Badge>
                    </div>
                    <p className="text-[11px] sm:text-xs text-zinc-400 truncate">
                      {selectedBiller.role} · {activeMonth?.label || monthKey}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Total Sales
                  </p>
                  <RollingNumber
                    value={selectedBiller.monthSales}
                    className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400"
                  />
                </div>
              </div>

              {/* Column Order Header */}
              <div className="hidden sm:grid shrink-0 grid-cols-12 px-7 py-2 bg-canvas/50 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <div className="col-span-4">Date &amp; Time</div>
                <div className="col-span-5">Remarks / Customer</div>
                <div className="col-span-3 text-right">Sale Amount</div>
              </div>

              {/* Scrollable Ledger with Thin Separation */}
              <div
                ref={ledgerScrollRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 pt-0 pb-2.5 space-y-2.5"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={`${monthKey}-${selectedBillerId}`}
                    initial={{ opacity: 0.4, y: 6, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    className="space-y-2.5"
                  >
                {groupedDays.length === 0 ? (
                  <div className="py-12">
                    <EmptyState
                      icon={<BookOpen className="h-5 w-5" />}
                      title={`No sales for ${selectedBiller.name}`}
                      description={
                        isEditable
                          ? 'Record your first sale entry for this month to start the register.'
                          : 'No sales were recorded during this historical period.'
                      }
                      action={
                        isEditable ? (
                          <Button
                            size="sm"
                            onClick={() => {
                              setFormErrors({});
                              setApiError(null);
                              setAddSaleOpen(true);
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Record First Sale
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                ) : (
                  groupedDays.map((group) => (
                    <div key={group.dateStr} className="space-y-0.5">
                      <div className="sticky top-0 z-[5] flex justify-center py-1.5 bg-surface">
                        <div className="inline-flex items-center gap-2 rounded-full bg-canvas px-3 py-1 text-[11px] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] shadow-sm">
                          <Calendar className="h-3 w-3 text-zinc-400" />
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                            {group.label}
                          </span>
                          <span className="text-zinc-400 tabular-nums text-[10px]">
                            {group.activeCount} {group.activeCount === 1 ? 'bill' : 'bills'}
                          </span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            +{formatINR(group.total)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 sm:space-y-0.5">
                        {group.items.map((entry, idx) => {
                          const isMorphTarget = entry._id === morphingEntryId;
                          return (
                          <motion.div
                            key={entry._id}
                            layout="position"
                            initial={
                              isMorphTarget
                                ? { opacity: 0, scale: 0.9, y: -12 }
                                : { opacity: 0, y: 6 }
                            }
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            transition={
                              isMorphTarget
                                ? { type: 'spring', stiffness: 420, damping: 24 }
                                : {
                                    type: 'spring',
                                    stiffness: 380,
                                    damping: 28,
                                    delay: Math.min((idx % PAGE_SIZE) * 0.01, 0.12),
                                  }
                            }
                            className={`group flex items-center justify-between sm:grid sm:grid-cols-12 gap-2.5 px-3 py-2 sm:py-2 bg-canvas/50 sm:bg-transparent hover:bg-muted/50 rounded-xl transition-colors ${
                              entry.isDeleted ? 'opacity-45' : ''
                            } ${isMorphTarget ? 'bg-emerald-500/12 ring-1 ring-emerald-500/40 shadow-sm' : ''}`}
                          >
                            <div className="hidden sm:block sm:col-span-4 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                              {dayjs(entry.date).tz(IST).format('DD MMM YYYY hh:mm A')}
                            </div>

                            <div className="sm:col-span-5 flex flex-col gap-0.5 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[13px] font-semibold sm:font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                  {entry.remarks || entry.customerName || 'Sale'}
                                </span>
                                {entry.billNumber && (
                                  <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                                    #{entry.billNumber}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="sm:hidden text-[10px] font-mono text-zinc-400 tabular-nums">
                                  {dayjs(entry.date).tz(IST).format('hh:mm A')}
                                </span>
                                {entry.isEdited && (
                                  <button
                                    type="button"
                                    onClick={() => setViewLogsEntry(entry)}
                                    title="View edit history"
                                    className="cursor-pointer hover:opacity-80 transition-opacity"
                                  >
                                    <Badge variant="warning">
                                      <History className="h-2.5 w-2.5" />
                                      Edited{entry.editLogs?.length ? ` (${entry.editLogs.length})` : ''}
                                    </Badge>
                                  </button>
                                )}
                                {entry.afterClosing && <Badge variant="warning">After Closing</Badge>}
                                {entry.isDeleted && <Badge variant="danger">Cancelled</Badge>}
                              </div>
                            </div>

                            <div className="sm:col-span-3 flex items-center justify-end gap-2 shrink-0">
                              {entry.isReconciled ? (
                                <span
                                  title="Reconciled & locked"
                                  aria-label="Locked"
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-surface sm:bg-canvas text-zinc-400"
                                >
                                  <Lock className="h-3 w-3" />
                                </span>
                              ) : (
                                isEditable &&
                                !entry.isDeleted && (
                                  <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditEntry(entry);
                                        setEditAmount(String(entry.amount));
                                        setEditRemarks(entry.remarks || '');
                                        setEditNote('');
                                      }}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:bg-muted hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                                      aria-label="Edit sale"
                                    >
                                      <Edit2 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const ok = await confirmDialog({
                                          title: 'Cancel Sales Entry?',
                                          description:
                                            'This will mark the entry as cancelled and reverse it from the biller and cash balance.',
                                          confirmLabel: 'Cancel Entry',
                                          variant: 'danger',
                                        });
                                        if (ok) {
                                          deleteSaleMutation.mutate(entry._id);
                                        }
                                      }}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:bg-muted hover:text-rose-600 cursor-pointer"
                                      aria-label="Delete sale"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )
                              )}
                              <span
                                className={`font-mono text-sm font-bold tabular-nums ${
                                  entry.isDeleted
                                    ? 'line-through text-zinc-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                +{formatINR(entry.amount)}
                              </span>
                            </div>
                          </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
                  </motion.div>
                </AnimatePresence>

                {/* Infinite Scroll Sentinel */}
                <div ref={entriesSentinelRef} className="py-2 flex justify-center">
                  {isFetchingNextPage && (
                    <span className="inline-flex items-center gap-2 text-xs text-zinc-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading more entries...
                    </span>
                  )}
                </div>
              </div>

              {isEditable && (
                <div className="hidden lg:flex shrink-0 px-5 py-2.5 bg-surface items-center justify-between gap-4">
                  <p className="hidden sm:block text-xs text-zinc-400">
                    Recording under{' '}
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {selectedBiller.name}
                    </span>
                  </p>
                  <Button
                    className="w-full sm:w-auto ml-auto"
                    onClick={() => {
                      setFormErrors({});
                      setApiError(null);
                      setAddSaleOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Record Sale
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-zinc-400 p-8">
              Add a billing person to start recording Day Book sales.
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      <Modal
        isOpen={addSaleOpen}
        onClose={() => setAddSaleOpen(false)}
        isDirty={!!saleAmount || !!remarks || !!billNumber || !!customerName}
        title={`Record Sale — ${selectedBiller?.name || ''}`}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setApiError(null);
            const amt = Number(saleAmount);
            if (!saleAmount || isNaN(amt) || amt <= 0) {
              setFormErrors({ saleAmount: 'Enter a valid sale amount greater than ₹0' });
              return;
            }
            setFormErrors({});
            const payload = {
              billerId: selectedBiller?._id,
              amount: amt,
              billNumber: billNumber || undefined,
              customerName: customerName || undefined,
              remarks: remarks || undefined,
            };
            if (!isOnline) {
              enqueueMutation({
                method: 'POST',
                url: '/api/v1/daybook/entries',
                body: payload,
                label: `Sale ₹${amt}`,
              });
              setAddSaleOpen(false);
              setSaleAmount('');
              setBillNumber('');
              setCustomerName('');
              setRemarks('');
              return;
            }
            addSaleMutation.mutate(payload, {
              onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to record sale'),
            });
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={apiError} />
          <Input
            label="Sale Amount (₹)"
            type="number"
            step="0.01"
            min="1"
            value={saleAmount}
            onChange={(e) => {
              setSaleAmount(e.target.value);
              if (formErrors.saleAmount) setFormErrors({});
            }}
            error={formErrors.saleAmount}
            autoFocus
          />
          <Input
            label="Remarks / Item"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g., PRINT, PAN*2, copy"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Bill # (optional)"
              value={billNumber}
              onChange={(e) => setBillNumber(e.target.value)}
            />
            <Input
              label="Customer (optional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAddSaleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={addSaleMutation.isPending}>
              Save Sale
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={addBillerOpen}
        onClose={() => setAddBillerOpen(false)}
        title="Add Billing Person"
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!billerName.trim()) {
              setFormErrors({ billerName: 'Billing person name is required' });
              return;
            }
            setFormErrors({});
            addBillerMutation.mutate({
              name: billerName.trim(),
              phone: billerPhone || undefined,
              role: billerRole,
            });
          }}
          className="space-y-4"
        >
          <Input
            label="Name"
            value={billerName}
            onChange={(e) => {
              setBillerName(e.target.value);
              if (formErrors.billerName) setFormErrors({});
            }}
            error={formErrors.billerName}
          />
          <Input
            label="Phone (optional)"
            value={billerPhone}
            onChange={(e) => setBillerPhone(e.target.value)}
          />
          <Input
            label="Role"
            value={billerRole}
            onChange={(e) => setBillerRole(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAddBillerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={addBillerMutation.isPending}>
              Add Biller
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!editEntry} onClose={() => setEditEntry(null)} title="Edit Sales Entry">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!editEntry) return;
            const amt = Number(editAmount);
            if (!editAmount || isNaN(amt) || amt <= 0) {
              setFormErrors({ editAmount: 'Enter a valid amount greater than ₹0' });
              return;
            }
            setFormErrors({});
            updateSaleMutation.mutate({
              id: editEntry._id,
              payload: {
                amount: amt,
                remarks: editRemarks,
                note: editNote || undefined,
              },
            });
          }}
          className="space-y-4"
        >
          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="1"
            value={editAmount}
            onChange={(e) => {
              setEditAmount(e.target.value);
              if (formErrors.editAmount) setFormErrors({});
            }}
            error={formErrors.editAmount}
          />
          <Input
            label="Remarks"
            value={editRemarks}
            onChange={(e) => setEditRemarks(e.target.value)}
          />
          <Input
            label="Reason for edit (optional)"
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditEntry(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={updateSaleMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!viewLogsEntry}
        onClose={() => setViewLogsEntry(null)}
        title="Edit History"
        subtitle={
          viewLogsEntry
            ? `Audit trail for ${viewLogsEntry.remarks || viewLogsEntry.customerName || 'Sale'}`
            : undefined
        }
        maxWidth="lg"
      >
        <div className="space-y-3">
          {!viewLogsEntry?.editLogs || viewLogsEntry.editLogs.length === 0 ? (
            <p className="text-xs text-zinc-400 py-4 text-center">
              No detailed edit logs recorded for this entry.
            </p>
          ) : (
            viewLogsEntry.editLogs
              .slice()
              .reverse()
              .map((log, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-canvas p-4 space-y-2 ring-1 ring-zinc-950/[0.04] dark:ring-white/[0.06]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {dayjs(log.editedAt).tz(IST).format('DD MMM YYYY · hh:mm A')}
                    </span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                      {formatINR(log.previousAmount)} →{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {formatINR(log.newAmount)}
                      </span>
                    </span>
                  </div>
                  {(log.previousRemarks !== log.newRemarks || log.newRemarks) && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300">
                      Remarks: <span className="text-zinc-400">{log.previousRemarks || '—'}</span>{' '}
                      → <span className="font-medium">{log.newRemarks || '—'}</span>
                    </p>
                  )}
                  {log.reason && (
                    <p className="text-[11px] text-zinc-400">Reason: {log.reason}</p>
                  )}
                </div>
              ))
          )}
        </div>
      </Modal>
    </div>
    </LayoutGroup>
  );
}
