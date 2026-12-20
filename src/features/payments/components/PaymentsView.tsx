'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  Plus,
  Search,
  Lock,
  Calendar,
  Edit2,
  Trash2,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
} from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatINR, getTodayISTClient } from '@/lib/format';
import { useToast, useConfirm } from '@/components/providers/Providers';
import { useNetworkSync } from '@/components/providers/NetworkSyncProvider';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { useMobileTabHistory } from '@/hooks/useMobileTabHistory';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { PageSkeleton, LedgerSkeleton } from '@/components/ui/Skeleton';

dayjs.extend(utc);
dayjs.extend(timezone);
const IST = 'Asia/Kolkata';
const PARTY_BATCH = 25;
const ENTRY_BATCH = 25;

interface PaymentEntry {
  _id: string;
  type: 'GIVEN' | 'REPAYMENT';
  amount: number;
  date: string;
  remarks?: string;
  isDeleted?: boolean;
  isReconciled?: boolean;
  afterClosing?: boolean;
}

interface PartyRecord {
  _id: string;
  partyName: string;
  phone?: string;
  totalGiven: number;
  totalRepaid: number;
  balanceDue: number;
  status: 'ACTIVE' | 'SETTLED';
  updatedAt: string;
  entryCount?: number;
  entries: PaymentEntry[];
}

export function PaymentsView() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const confirmDialog = useConfirm();
  const { isOnline, enqueueMutation } = useNetworkSync();
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string>('');
  const [mobileTab, setMobileTab] = useMobileTabHistory<'parties' | 'ledger'>('parties');

  const [search, setSearch] = useState('');
  const [pillFilter, setPillFilter] = useState<'ALL' | 'DUE' | 'SETTLED'>('ALL');
  const [sortBy, setSortBy] = useState<'RECENT' | 'HIGH' | 'NAME'>('RECENT');

  const [visiblePartyLimit, setVisiblePartyLimit] = useState(PARTY_BATCH);
  const [visibleEntryLimit, setVisibleEntryLimit] = useState(ENTRY_BATCH);

  const [addPartyOpen, setAddPartyOpen] = useState(false);
  const [txModalMode, setTxModalMode] = useState<'GAVE' | 'GOT' | null>(null);
  const [editTarget, setEditTarget] = useState<PaymentEntry | null>(null);

  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyAmount, setNewPartyAmount] = useState('');

  const [txAmount, setTxAmount] = useState('');
  const [txRemarks, setTxRemarks] = useState('');

  const [editAmount, setEditAmount] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    party: PartyRecord;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const { data, isLoading } = useQuery({
    queryKey: ['payments', 'credits'],
    queryFn: () =>
      apiClient.get<{ credits: PartyRecord[]; totalReceivables: number }>('/api/v1/credits'),
  });

  const totals = useMemo(() => {
    const list = data?.credits || [];
    let youllGet = 0;
    let youllGive = 0;
    for (const c of list) {
      if (c.balanceDue > 0) youllGet += c.balanceDue;
      else if (c.balanceDue < 0) youllGive += Math.abs(c.balanceDue);
    }
    return { youllGet, youllGive };
  }, [data]);

  const filteredParties = useMemo(() => {
    const list = data?.credits || [];
    return list
      .filter((c) => {
        if (pillFilter === 'DUE' && c.balanceDue <= 0) return false;
        if (pillFilter === 'SETTLED' && c.balanceDue !== 0) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            c.partyName.toLowerCase().includes(q) ||
            (c.phone && c.phone.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'HIGH') return Math.abs(b.balanceDue) - Math.abs(a.balanceDue);
        if (sortBy === 'NAME') return a.partyName.localeCompare(b.partyName);
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [data, pillFilter, search, sortBy]);

  useEffect(() => {
    setVisiblePartyLimit(PARTY_BATCH);
  }, [search, pillFilter, sortBy]);

  useEffect(() => {
    setVisibleEntryLimit(ENTRY_BATCH);
  }, [selectedId]);

  useEffect(() => {
    if (filteredParties.length > 0 && !filteredParties.some((p) => p._id === selectedId)) {
      setSelectedId(filteredParties[0]._id);
    }
  }, [filteredParties, selectedId]);

  const visibleParties = useMemo(
    () => filteredParties.slice(0, visiblePartyLimit),
    [filteredParties, visiblePartyLimit]
  );
  const hasMoreParties = visiblePartyLimit < filteredParties.length;
  const loadMoreParties = useCallback(() => {
    setVisiblePartyLimit((n) => n + PARTY_BATCH);
  }, []);
  const partiesSentinelRef = useInfiniteScroll(loadMoreParties, hasMoreParties);

  const selectedParty = filteredParties.find((p) => p._id === selectedId) || filteredParties[0];

  const { data: selectedPartyDetail, isLoading: partyDetailLoading } = useQuery({
    queryKey: ['payments', 'party', selectedParty?._id],
    enabled: !!selectedParty?._id,
    queryFn: () =>
      apiClient.get<PartyRecord>(
        `/api/v1/credits/${selectedParty!._id}?limit=150`
      ),
  });

  const allDescEntries = useMemo(() => {
    const sourceEntries =
      selectedPartyDetail?._id === selectedParty?._id
        ? selectedPartyDetail?.entries || []
        : selectedParty?.entries || [];
    if (!selectedParty) return [];
    const active = sourceEntries
      .filter((e) => !e.isDeleted)
      .slice()
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let running = 0;
    const withBalance = active.map((e) => {
      running += e.type === 'GIVEN' ? e.amount : -e.amount;
      return { ...e, runningBalance: running };
    });

    return withBalance.slice().reverse();
  }, [selectedParty, selectedPartyDetail]);

  const visibleEntries = useMemo(
    () => allDescEntries.slice(0, visibleEntryLimit),
    [allDescEntries, visibleEntryLimit]
  );
  const hasMoreEntries = visibleEntryLimit < allDescEntries.length;
  const loadMoreEntries = useCallback(() => {
    setVisibleEntryLimit((n) => n + ENTRY_BATCH);
  }, []);
  const entriesSentinelRef = useInfiniteScroll(loadMoreEntries, hasMoreEntries);

  const groupedEntries = useMemo(() => {
    const todayStr = getTodayISTClient();
    const yesterdayStr = dayjs.tz(todayStr, IST).subtract(1, 'day').format('YYYY-MM-DD');

    const map = new Map<
      string,
      { dateStr: string; label: string; items: (PaymentEntry & { runningBalance: number })[] }
    >();

    for (const item of visibleEntries) {
      const dStr = dayjs(item.date).tz(IST).format('YYYY-MM-DD');
      if (!map.has(dStr)) {
        const formatted = dayjs.tz(dStr, IST).format('DD MMM YYYY');
        const label =
          dStr === todayStr
            ? `Today, ${formatted}`
            : dStr === yesterdayStr
            ? `Yesterday, ${formatted}`
            : dayjs.tz(dStr, IST).format('ddd, DD MMM YYYY');
        map.set(dStr, { dateStr: dStr, label, items: [] });
      }
      map.get(dStr)!.items.push(item);
    }

    return Array.from(map.values());
  }, [visibleEntries]);

  const addPartyMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient.post<PartyRecord>('/api/v1/credits/customers', payload),
    onSuccess: (created) => {
      showToast('Party added');
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setSelectedId(created._id);
      setAddPartyOpen(false);
      setNewPartyName('');
      setNewPartyPhone('');
      setNewPartyAmount('');
    },
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'Failed to add party', 'error'),
  });

  const giveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient.post('/api/v1/credits/give', payload),
    onMutate: async (payload) => {
      const creditsKey = ['payments', 'credits'];
      await queryClient.cancelQueries({ queryKey: creditsKey });
      const previous = queryClient.getQueryData<{ credits: PartyRecord[]; totalReceivables: number }>(creditsKey);

      const amountNum = Number(payload.amount || 0);
      const targetName = (payload.partyName as string) || '';
      const optimisticEntry: PaymentEntry = {
        _id: `opt-${Date.now()}`,
        type: 'GIVEN',
        amount: amountNum,
        date: new Date().toISOString(),
        remarks: (payload.remarks as string) || undefined,
      };

      queryClient.setQueryData<{ credits: PartyRecord[]; totalReceivables: number }>(creditsKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          totalReceivables: old.totalReceivables + amountNum,
          credits: old.credits.map((party) =>
            party.partyName === targetName || party._id === selectedId
              ? {
                  ...party,
                  totalGiven: party.totalGiven + amountNum,
                  balanceDue: party.balanceDue + amountNum,
                  status: party.balanceDue + amountNum > 0 ? 'ACTIVE' : 'SETTLED',
                  updatedAt: new Date().toISOString(),
                  entries: [optimisticEntry, ...party.entries],
                }
              : party
          ),
        };
      });

      setTxModalMode(null);
      setTxAmount('');
      setTxRemarks('');
      return { previous, creditsKey };
    },
    onSuccess: () => {
      showToast('Recorded "You Gave" entry');
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.creditsKey, context.previous);
      }
      showToast(err instanceof Error ? err.message : 'Failed to save', 'error');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const gotMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiClient.post(`/api/v1/credits/${id}/repay`, payload),
    onMutate: async ({ id, payload }) => {
      const creditsKey = ['payments', 'credits'];
      await queryClient.cancelQueries({ queryKey: creditsKey });
      const previous = queryClient.getQueryData<{ credits: PartyRecord[]; totalReceivables: number }>(creditsKey);

      const amountNum = Number(payload.amount || 0);
      const optimisticEntry: PaymentEntry = {
        _id: `opt-${Date.now()}`,
        type: 'REPAYMENT',
        amount: amountNum,
        date: new Date().toISOString(),
        remarks: (payload.remarks as string) || undefined,
      };

      queryClient.setQueryData<{ credits: PartyRecord[]; totalReceivables: number }>(creditsKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          totalReceivables: old.totalReceivables - amountNum,
          credits: old.credits.map((party) =>
            party._id === id
              ? {
                  ...party,
                  totalRepaid: party.totalRepaid + amountNum,
                  balanceDue: party.balanceDue - amountNum,
                  status: party.balanceDue - amountNum === 0 ? 'SETTLED' : 'ACTIVE',
                  updatedAt: new Date().toISOString(),
                  entries: [optimisticEntry, ...party.entries],
                }
              : party
          ),
        };
      });

      setTxModalMode(null);
      setTxAmount('');
      setTxRemarks('');
      return { previous, creditsKey };
    },
    onSuccess: () => {
      showToast('Recorded "You Got" payment');
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.creditsKey, context.previous);
      }
      showToast(err instanceof Error ? err.message : 'Failed to save', 'error');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const updateEntryMutation = useMutation({
    mutationFn: ({
      creditId,
      entryId,
      payload,
    }: {
      creditId: string;
      entryId: string;
      payload: Record<string, unknown>;
    }) => apiClient.patch(`/api/v1/credits/${creditId}/entries/${entryId}`, payload),
    onSuccess: () => {
      showToast('Entry updated');
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setEditTarget(null);
    },
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'Update failed', 'error'),
  });

  const deleteEntryMutation = useMutation({
    mutationFn: ({ creditId, entryId }: { creditId: string; entryId: string }) =>
      apiClient.delete(`/api/v1/credits/${creditId}/entries/${entryId}`),
    onMutate: async ({ creditId, entryId }) => {
      const creditsKey = ['payments', 'credits'];
      await queryClient.cancelQueries({ queryKey: creditsKey });
      const previous = queryClient.getQueryData<{ credits: PartyRecord[]; totalReceivables: number }>(creditsKey);

      queryClient.setQueryData<{ credits: PartyRecord[]; totalReceivables: number }>(creditsKey, (old) => {
        if (!old) return old;
        let deltaReceivable = 0;
        const nextCredits = old.credits.map((party) => {
          if (party._id !== creditId) return party;
          const target = party.entries.find((e) => e._id === entryId);
          if (!target || target.isDeleted) return party;
          const delta = target.type === 'GIVEN' ? -target.amount : target.amount;
          deltaReceivable = delta;
          const nextBalance = party.balanceDue + delta;
          return {
            ...party,
            totalGiven: target.type === 'GIVEN' ? party.totalGiven - target.amount : party.totalGiven,
            totalRepaid: target.type === 'REPAYMENT' ? party.totalRepaid - target.amount : party.totalRepaid,
            balanceDue: nextBalance,
            status: nextBalance === 0 ? ('SETTLED' as const) : ('ACTIVE' as const),
            entries: party.entries.map((entry) =>
              entry._id === entryId ? { ...entry, isDeleted: true } : entry
            ),
          };
        });
        return {
          ...old,
          totalReceivables: old.totalReceivables + deltaReceivable,
          credits: nextCredits,
        };
      });

      return { previous, creditsKey };
    },
    onSuccess: () => {
      showToast('Entry deleted');
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.creditsKey, context.previous);
      }
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const deletePartyMutation = useMutation({
    mutationFn: (creditId: string) => apiClient.delete(`/api/v1/credits/${creditId}`),
    onSuccess: (_res, creditId) => {
      showToast('Party and all entries permanently deleted');
      if (selectedId === creditId) {
        setSelectedId('');
      }
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
    },
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'Failed to delete party', 'error'),
  });

  if (isLoading || !data) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas px-0 lg:px-4 lg:pb-4">
      {/* Mobile Segmented Control */}
      <div className="lg:hidden bg-surface px-3 py-2">
        <div className="grid grid-cols-2 rounded-2xl bg-muted p-1 gap-1">
          {(
            [
              { id: 'parties', label: `Parties (${data.credits.length})` },
              { id: 'ledger', label: selectedParty ? selectedParty.partyName : 'Ledger' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className="relative min-h-[36px] rounded-xl text-xs font-semibold truncate px-2 cursor-pointer"
            >
              {mobileTab === tab.id && (
                <motion.div
                  layoutId="payments-mobile-tab"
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
      </div>

      {/* 2-Pane Floating Layout */}
      <div className="flex-1 flex gap-3 min-h-0 overflow-hidden">
        {/* LEFT PANE: Parties with Infinite Scroll */}
        <section
          className={`${
            mobileTab === 'parties' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex lg:flex-none flex-col w-full lg:w-96 shrink-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          <div className="shrink-0 sticky top-0 z-10 bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-zinc-950 dark:text-zinc-50">Payments</h1>
                <Badge variant="info">{data.credits.length}</Badge>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-canvas px-3.5 py-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                  You&apos;ll Give <ArrowUpRight className="h-3 w-3 text-emerald-500" />
                </span>
                <RollingNumber
                  value={totals.youllGive}
                  className="mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400"
                />
              </div>
              <div className="rounded-2xl bg-canvas px-3.5 py-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                  You&apos;ll Get <ArrowDownLeft className="h-3 w-3 text-rose-500" />
                </span>
                <RollingNumber
                  value={totals.youllGet}
                  className="mt-0.5 text-sm font-bold text-rose-600 dark:text-rose-400"
                />
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Name or Phone Number"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 rounded-xl bg-canvas pl-9 pr-3 text-xs text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'DUE', label: 'Due' },
                    { id: 'SETTLED', label: 'Settled' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setPillFilter(pill.id)}
                    className="relative rounded-xl px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    {pillFilter === pill.id && (
                      <motion.div
                        layoutId="payments-filter-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-zinc-900 dark:bg-zinc-100"
                      />
                    )}
                    <span
                      className={`relative z-10 ${
                        pillFilter === pill.id
                          ? 'text-white dark:text-zinc-950'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {pill.label}
                    </span>
                  </button>
                ))}
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'RECENT' | 'HIGH' | 'NAME')}
                className="rounded-xl bg-canvas px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 focus:outline-none cursor-pointer"
              >
                <option value="RECENT">Recent</option>
                <option value="HIGH">Highest</option>
                <option value="NAME">A–Z</option>
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2 space-y-1.5">
            {visibleParties.length === 0 ? (
              data.credits.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<Users className="h-5 w-5" />}
                    title="No parties yet"
                    description="Add your first customer or party to track You Gave and You Got balances."
                    action={
                      <Button size="sm" onClick={() => setAddPartyOpen(true)}>
                        <Plus className="h-3.5 w-3.5" />
                        Add First Party
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="p-4">
                  <EmptyState
                    icon={<Search className="h-5 w-5" />}
                    title="No matching parties"
                    description="Try adjusting your search or filter selection."
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSearch('');
                          setPillFilter('ALL');
                        }}
                      >
                        Clear Filters
                      </Button>
                    }
                  />
                </div>
              )
            ) : (
              visibleParties.map((p) => {
                const selected = p._id === selectedParty?._id;
                const isDue = p.balanceDue > 0;
                const isAdvance = p.balanceDue < 0;
                return (
                  <motion.button
                    key={p._id}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => {
                      setSelectedId(p._id);
                      setMobileTab('ledger');
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ party: p, x: e.clientX, y: e.clientY });
                    }}
                    className={`relative w-full rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      selected ? '' : 'hover:bg-canvas/80'
                    }`}
                  >
                    {selected && (
                      <motion.div
                        layoutId="payment-party-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-2xl bg-blue-50 dark:bg-blue-500/15"
                      />
                    )}
                    <div className="relative z-10 flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 text-xs font-bold uppercase">
                        {p.partyName.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-zinc-950 dark:text-zinc-50">
                          {p.partyName}
                        </p>
                        <p className="text-[11px] text-zinc-400 font-mono">
                          {dayjs(p.updatedAt).tz(IST).format('DD MMM YYYY')}
                        </p>
                      </div>
                    </div>
                    <div className="relative z-10 text-right shrink-0">
                      <p
                        className={`font-mono text-sm font-bold tabular-nums ${
                          isDue
                            ? 'text-rose-600 dark:text-rose-400'
                            : isAdvance
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-400'
                        }`}
                      >
                        {formatINR(Math.abs(p.balanceDue))}
                      </p>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                        {isDue ? "You'll Get" : isAdvance ? "You'll Give" : 'Settled'}
                      </p>
                    </div>
                  </motion.button>
                );
              })
            )}
            <div ref={partiesSentinelRef} className="h-2" />
          </div>

          <div className="p-3">
            <Button
              className="w-full bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/20"
              onClick={() => setAddPartyOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Add Party
            </Button>
          </div>
        </section>

        {/* RIGHT PANE: Floating Ledger Cards with Infinite Scroll */}
        <section
          className={`${
            mobileTab === 'ledger' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex flex-col flex-1 min-w-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          {selectedParty ? (
            <>
              <div className="shrink-0 sticky top-0 z-10 bg-surface border-b border-zinc-200/50 dark:border-zinc-800/50 px-4 sm:px-5 py-2.5 sm:py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 text-sm font-bold uppercase">
                    {selectedParty.partyName.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-bold text-zinc-950 dark:text-zinc-50">
                      {selectedParty.partyName}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {selectedParty.phone || 'No phone number'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {selectedParty.balanceDue > 0
                      ? "You'll Get"
                      : selectedParty.balanceDue < 0
                      ? "You'll Give"
                      : 'Settled'}
                  </p>
                  <RollingNumber
                    value={Math.abs(selectedParty.balanceDue)}
                    className={`text-lg font-bold ${
                      selectedParty.balanceDue > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : selectedParty.balanceDue < 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500'
                    }`}
                  />
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 pt-0 pb-2.5 space-y-2.5">
                {partyDetailLoading ? (
                  <LedgerSkeleton rows={6} />
                ) : groupedEntries.length === 0 ? (
                  <div className="py-20 text-center text-xs text-zinc-400 flex flex-col items-center gap-2">
                    <Users className="h-6 w-6 text-zinc-400" />
                    <span>No entries yet for {selectedParty.partyName}.</span>
                  </div>
                ) : (
                  groupedEntries.map((group) => (
                    <div key={group.dateStr} className="space-y-0.5">
                      <div className="sticky top-0 z-[5] flex justify-center py-1.5 bg-surface">
                        <div className="inline-flex items-center gap-2 rounded-full bg-canvas px-3 py-1 text-[11px] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] shadow-sm">
                          <Calendar className="h-3 w-3 text-zinc-400" />
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                            {group.label}
                          </span>
                        </div>
                      </div>

                      <div>
                        {group.items.map((entry, idx) => {
                          const isGave = entry.type === 'GIVEN';
                          return (
                            <motion.div
                              key={entry._id}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                type: 'spring',
                                stiffness: 380,
                                damping: 28,
                                delay: Math.min((idx % ENTRY_BATCH) * 0.01, 0.12),
                              }}
                              className="group flex items-center justify-between gap-2.5 px-2.5 py-1.5 sm:py-2 border-b border-zinc-200/50 dark:border-zinc-800/50 last:border-b-0 hover:bg-muted/40 rounded-lg transition-colors"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      isGave
                                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                    }`}
                                  >
                                    {isGave ? 'You Gave' : 'You Got'}
                                  </span>
                                  {entry.remarks?.trim() && (
                                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                      {entry.remarks.trim()}
                                    </span>
                                  )}
                                  {entry.afterClosing && (
                                    <Badge variant="warning">After Closing</Badge>
                                  )}
                                </div>
                                <p className="font-mono text-[11px] text-zinc-400">
                                  {dayjs(entry.date).tz(IST).format('DD MMM YYYY · hh:mm A')} · Bal{' '}
                                  {formatINR(Math.abs(entry.runningBalance))}
                                  {entry.runningBalance < 0 ? ' (Adv)' : ''}
                                </p>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                {entry.isReconciled ? (
                                  <span
                                    title="Reconciled & locked"
                                    aria-label="Locked"
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-canvas text-zinc-400"
                                  >
                                    <Lock className="h-3 w-3" />
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditTarget(entry);
                                        setEditAmount(String(entry.amount));
                                        setEditRemarks(entry.remarks || '');
                                      }}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:bg-muted hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                                      aria-label="Edit entry"
                                    >
                                      <Edit2 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const ok = await confirmDialog({
                                          title: 'Delete Payment Entry?',
                                          description:
                                            'This will remove the entry and recalculate the net balance for this party.',
                                          confirmLabel: 'Delete Entry',
                                          variant: 'danger',
                                        });
                                        if (ok) {
                                          deleteEntryMutation.mutate({
                                            creditId: selectedParty._id,
                                            entryId: entry._id,
                                          });
                                        }
                                      }}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:bg-muted hover:text-rose-600 cursor-pointer"
                                      aria-label="Delete entry"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}
                                <span
                                  className={`font-mono text-sm font-bold tabular-nums ${
                                    isGave
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {isGave ? '-' : '+'}
                                  {formatINR(entry.amount)}
                                </span>
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
                <div ref={entriesSentinelRef} className="h-2" />
              </div>

              <div className="px-5 py-3 bg-surface flex items-center justify-center gap-3">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scaleX: 1.03, scaleY: 0.94 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  type="button"
                  onClick={() => setTxModalMode('GAVE')}
                  className="flex-1 max-w-xs min-h-[44px] rounded-2xl bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25 font-semibold text-sm transition-colors cursor-pointer"
                >
                  You Gave ₹
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scaleX: 1.03, scaleY: 0.94 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  type="button"
                  onClick={() => setTxModalMode('GOT')}
                  className="flex-1 max-w-xs min-h-[44px] rounded-2xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25 font-semibold text-sm transition-colors cursor-pointer"
                >
                  You Got ₹
                </motion.button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-zinc-400 p-8">
              Add a party to start tracking You Gave &amp; You Got payments.
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      <Modal
        isOpen={addPartyOpen}
        onClose={() => {
          setAddPartyOpen(false);
          setFormErrors({});
          setApiError(null);
        }}
        title="Add Party"
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setApiError(null);
            if (!newPartyName.trim()) {
              setFormErrors({ newPartyName: 'Party name is required' });
              return;
            }
            if (newPartyAmount && (isNaN(Number(newPartyAmount)) || Number(newPartyAmount) < 0)) {
              setFormErrors({ newPartyAmount: 'Amount cannot be negative' });
              return;
            }
            setFormErrors({});
            addPartyMutation.mutate(
              {
                partyName: newPartyName.trim(),
                phone: newPartyPhone || undefined,
                amount: newPartyAmount ? Number(newPartyAmount) : 0,
              },
              {
                onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to add party'),
              }
            );
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={apiError} />
          <Input
            label="Party Name"
            value={newPartyName}
            onChange={(e) => {
              setNewPartyName(e.target.value);
              if (formErrors.newPartyName) setFormErrors({});
            }}
            error={formErrors.newPartyName}
          />
          <Input
            label="Phone Number (optional)"
            value={newPartyPhone}
            onChange={(e) => setNewPartyPhone(e.target.value)}
          />
          <Input
            label="Opening Credit Given (₹, optional)"
            type="number"
            step="0.01"
            min="0"
            value={newPartyAmount}
            onChange={(e) => setNewPartyAmount(e.target.value)}
            error={formErrors.newPartyAmount}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAddPartyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={addPartyMutation.isPending}>
              Add Party
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!txModalMode}
        onClose={() => {
          setTxModalMode(null);
          setFormErrors({});
          setApiError(null);
        }}
        title={
          txModalMode === 'GAVE'
            ? `You Gave ₹ — ${selectedParty?.partyName || ''}`
            : `You Got ₹ — ${selectedParty?.partyName || ''}`
        }
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setApiError(null);
            if (!selectedParty) return;
            const amt = Number(txAmount);
            if (!txAmount || isNaN(amt) || amt <= 0) {
              setFormErrors({ txAmount: 'Enter a valid amount greater than ₹0' });
              return;
            }
            setFormErrors({});
            if (txModalMode === 'GAVE') {
              const payload = {
                partyName: selectedParty.partyName,
                amount: amt,
                remarks: txRemarks || undefined,
              };
              if (!isOnline) {
                enqueueMutation({
                  method: 'POST',
                  url: '/api/v1/credits/give',
                  body: payload,
                  label: `You Gave ₹${amt} to ${selectedParty.partyName}`,
                });
                setTxModalMode(null);
                setTxAmount('');
                setTxRemarks('');
                return;
              }
              giveMutation.mutate(payload, {
                onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to save'),
              });
            } else {
              const payload = {
                amount: amt,
                remarks: txRemarks || undefined,
              };
              if (!isOnline) {
                enqueueMutation({
                  method: 'POST',
                  url: `/api/v1/credits/${selectedParty._id}/repay`,
                  body: payload,
                  label: `You Got ₹${amt} from ${selectedParty.partyName}`,
                });
                setTxModalMode(null);
                setTxAmount('');
                setTxRemarks('');
                return;
              }
              gotMutation.mutate(
                { id: selectedParty._id, payload },
                {
                  onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to save'),
                }
              );
            }
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={apiError} />
          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="1"
            value={txAmount}
            onChange={(e) => {
              setTxAmount(e.target.value);
              if (formErrors.txAmount) setFormErrors({});
            }}
            error={formErrors.txAmount}
            autoFocus
          />
          <Input
            label="Remarks (optional)"
            value={txRemarks}
            onChange={(e) => setTxRemarks(e.target.value)}
            placeholder="Add a remark (optional)"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setTxModalMode(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={txModalMode === 'GAVE' ? 'danger' : 'primary'}
              isLoading={giveMutation.isPending || gotMutation.isPending}
            >
              {txModalMode === 'GAVE' ? 'Save You Gave' : 'Save You Got'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!editTarget} onClose={() => setEditTarget(null)} title="Edit Payment Entry">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedParty || !editTarget) return;
            const amt = Number(editAmount);
            if (!editAmount || isNaN(amt) || amt <= 0) {
              setFormErrors({ editAmount: 'Enter a valid amount greater than ₹0' });
              return;
            }
            setFormErrors({});
            updateEntryMutation.mutate({
              creditId: selectedParty._id,
              entryId: editTarget._id,
              payload: { amount: amt, remarks: editRemarks },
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
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={updateEntryMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.12 }}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              left: Math.min(contextMenu.x, typeof window !== 'undefined' ? window.innerWidth - 250 : contextMenu.x),
              top: Math.min(contextMenu.y, typeof window !== 'undefined' ? window.innerHeight - 130 : contextMenu.y),
            }}
            className="fixed z-50 w-60 rounded-2xl bg-surface p-1.5 shadow-xl ring-1 ring-zinc-950/10 dark:ring-white/10"
            role="menu"
          >
            <div className="px-3 py-2 border-b border-zinc-200/60 dark:border-zinc-800/60">
              <p className="text-xs font-bold text-zinc-950 dark:text-zinc-50 truncate">
                {contextMenu.party.partyName}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                {contextMenu.party.balanceDue === 0
                  ? 'Settled (₹0)'
                  : `Balance: ${formatINR(Math.abs(contextMenu.party.balanceDue))}`}
              </p>
            </div>
            <button
              type="button"
              role="menuitem"
              disabled={contextMenu.party.balanceDue !== 0 || deletePartyMutation.isPending}
              onClick={async () => {
                const target = contextMenu.party;
                setContextMenu(null);
                if (target.balanceDue !== 0) return;
                const activeCount =
                  target.entryCount ?? target.entries.filter((e) => !e.isDeleted).length;
                const ok = await confirmDialog({
                  title: `Delete "${target.partyName}" permanently?`,
                  description: `This will permanently delete this party and all ${activeCount} ledger entries from the database. This cannot be undone.`,
                  confirmLabel: 'Delete Permanently',
                  variant: 'danger',
                });
                if (ok) {
                  deletePartyMutation.mutate(target._id);
                }
              }}
              className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <div>
                <p>Delete Party &amp; All Entries</p>
                {contextMenu.party.balanceDue !== 0 && (
                  <p className="text-[10px] font-normal text-zinc-500 dark:text-zinc-400">
                    Allowed only when balance is ₹0
                  </p>
                )}
              </div>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
