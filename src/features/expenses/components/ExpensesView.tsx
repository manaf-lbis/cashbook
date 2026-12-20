'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  Receipt,
  Plus,
  Search,
  Edit2,
  Trash2,
  Calendar,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { useScrollActiveMonth } from '@/hooks/useScrollActiveMonth';
import { useMobileTabHistory } from '@/hooks/useMobileTabHistory';
import { formatINR, getCurrentMonthISTClient, getTodayISTClient } from '@/lib/format';
import { useToast, useConfirm } from '@/components/providers/Providers';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageSkeleton } from '@/components/ui/Skeleton';

dayjs.extend(utc);
dayjs.extend(timezone);
const IST = 'Asia/Kolkata';

const EXPENSE_CATEGORIES = [
  'operational',
  'utility',
  'miscellaneous',
  'supplies',
  'maintenance',
];

interface MonthSummary {
  monthKey: string;
  monthName: string;
  totalAmount: number;
  count: number;
}

interface ExpenseRow {
  _id: string;
  expenseId: string;
  date: string;
  category: string;
  amount: number;
  notes: string;
  afterClosing?: boolean;
  createdAt: string;
}

interface MonthlyExpensesResponse {
  monthKey: string;
  year: number;
  months: MonthSummary[];
  expenses: ExpenseRow[];
  totalAmount: number;
  todayTotal: number;
}

export function ExpensesView() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const confirmDialog = useConfirm();

  const todayStr = getTodayISTClient();
  const currentMonthKey = getCurrentMonthISTClient();
  const currentYear = Number(currentMonthKey.split('-')[0]);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [monthKey, setMonthKey] = useState<string>(currentMonthKey);
  const [mobileTab, setMobileTab] = useMobileTabHistory<'months' | 'ledger'>('ledger');

  const [dateFilter, setDateFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRow | null>(null);
  const [expDate, setExpDate] = useState(todayStr);
  const [expCategory, setExpCategory] = useState('operational');
  const [expAmount, setExpAmount] = useState('');
  const [expNotes, setExpNotes] = useState('');

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['expenses-book', monthKey, selectedYear, dateFilter, categoryFilter, search],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set('monthKey', monthKey);
      params.set('year', String(selectedYear));
      if (dateFilter) params.set('date', dateFilter);
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
      if (search.trim()) params.set('search', search.trim());
      return apiClient.get<MonthlyExpensesResponse>(
        `/api/v1/reconciliation/expenses?${params.toString()}`
      );
    },
    placeholderData: keepPreviousData,
  });

  const monthListRef = useScrollActiveMonth(
    monthKey,
    data?.months?.length ?? 0,
    !isLoading && !!data,
    mobileTab
  );

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['expenses-book'] });
    queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: { date: string; category: string; amount: number; notes?: string }) =>
      apiClient.post('/api/v1/reconciliation/expenses', payload),
    onSuccess: () => {
      showToast('Expense recorded & Cash-End updated');
      invalidateAll();
      setModalOpen(false);
      setExpAmount('');
      setExpNotes('');
    },
    onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to save expense'),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: { category?: string; amount?: number; notes?: string };
    }) => apiClient.patch(`/api/v1/reconciliation/expenses/${id}`, payload),
    onSuccess: () => {
      showToast('Expense updated & Cash-End recalculated');
      invalidateAll();
      setEditingExpense(null);
      setModalOpen(false);
    },
    onError: (err) => setApiError(err instanceof Error ? err.message : 'Failed to update expense'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/v1/reconciliation/expenses/${id}`),
    onSuccess: () => {
      showToast('Expense deleted & Cash-End recalculated');
      invalidateAll();
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Delete failed', 'error'),
  });

  const groupedDays = useMemo(() => {
    const list = data?.expenses || [];
    const yesterdayStr = dayjs.tz(todayStr, IST).subtract(1, 'day').format('YYYY-MM-DD');
    const map = new Map<string, { dateStr: string; label: string; total: number; items: ExpenseRow[] }>();

    for (const item of list) {
      const dStr = item.date;
      if (!map.has(dStr)) {
        const formatted = dayjs.tz(dStr, IST).format('DD MMM YYYY');
        const label =
          dStr === todayStr
            ? `Today, ${formatted}`
            : dStr === yesterdayStr
            ? `Yesterday, ${formatted}`
            : dayjs.tz(dStr, IST).format('ddd, DD MMM YYYY');
        map.set(dStr, { dateStr: dStr, label, total: 0, items: [] });
      }
      const grp = map.get(dStr)!;
      grp.items.push(item);
      grp.total += item.amount;
    }

    return Array.from(map.values());
  }, [data?.expenses, todayStr]);

  if (isLoading || !data) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  const activeMonth = data.months.find((m) => m.monthKey === monthKey);
  const hasFilters = !!dateFilter || categoryFilter !== 'ALL' || !!search.trim();

  const openAdd = () => {
    setEditingExpense(null);
    const defaultDate =
      dateFilter || (monthKey === currentMonthKey ? todayStr : `${monthKey}-01`);
    setExpDate(defaultDate);
    setExpCategory('operational');
    setExpAmount('');
    setExpNotes('');
    setFormErrors({});
    setApiError(null);
    setModalOpen(true);
  };

  const openEdit = (exp: ExpenseRow) => {
    setEditingExpense(exp);
    setExpDate(exp.date);
    setExpCategory(exp.category || 'operational');
    setExpAmount(String(exp.amount));
    setExpNotes(exp.notes || '');
    setFormErrors({});
    setApiError(null);
    setModalOpen(true);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas px-0 lg:px-4 lg:pb-4">
      {/* Mobile Segmented Control + Always-Visible Add Expense Button */}
      <div className="lg:hidden shrink-0 sticky top-0 z-20 bg-surface px-3 py-2 flex items-center gap-2 border-b border-zinc-200/50 dark:border-zinc-800/50">
        <div className="flex-1 grid grid-cols-2 rounded-2xl bg-muted p-1 gap-1">
          {(['months', 'ledger'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setMobileTab(tab)}
              className="relative min-h-[34px] rounded-xl text-xs font-semibold capitalize cursor-pointer"
            >
              {mobileTab === tab && (
                <motion.div
                  layoutId="expenses-mobile-tab"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-surface shadow-sm"
                />
              )}
              <span
                className={`relative z-10 ${
                  mobileTab === tab ? 'text-zinc-950 dark:text-zinc-50' : 'text-zinc-500'
                }`}
              >
                {tab === 'months' ? `Months (${selectedYear})` : activeMonth?.monthName || 'Expenses'}
              </span>
            </button>
          ))}
        </div>
        <Button size="sm" onClick={openAdd} className="shrink-0 h-[38px] px-3 rounded-xl">
          <Plus className="h-3.5 w-3.5" />
          Expense
        </Button>
      </div>

      {/* 2-Pane Monthly Expenses Book Layout */}
      <div className="flex-1 flex gap-3 min-h-0 overflow-hidden">
        {/* LEFT PANE: Monthly Selector with Year Picker */}
        <section
          className={`${
            mobileTab === 'months' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex lg:flex-none flex-col w-full lg:w-64 shrink-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          <div className="shrink-0 sticky top-0 z-10 bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400">
                <Receipt className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">Expenses Book</h1>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Monthly Ledger</p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-canvas p-1.5">
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                aria-label="Previous year"
                onClick={() => {
                  const nextYr = selectedYear - 1;
                  setSelectedYear(nextYr);
                  setMonthKey(`${nextYr}-${monthKey.slice(5, 7)}`);
                  setDateFilter('');
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-surface hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </motion.button>
              <select
                aria-label="Select year"
                value={selectedYear}
                onChange={(e) => {
                  const nextYr = Number(e.target.value);
                  setSelectedYear(nextYr);
                  setMonthKey(`${nextYr}-${monthKey.slice(5, 7)}`);
                  setDateFilter('');
                }}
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
                onClick={() => {
                  const nextYr = selectedYear + 1;
                  setSelectedYear(nextYr);
                  setMonthKey(`${nextYr}-${monthKey.slice(5, 7)}`);
                  setDateFilter('');
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-surface hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </motion.button>
            </div>
          </div>

          <div
            ref={monthListRef}
            className="flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3 space-y-1.5"
          >
            {data.months.map((m) => {
              const selected = m.monthKey === monthKey;
              return (
                <motion.button
                  key={m.monthKey}
                  data-month-key={m.monthKey}
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => {
                    setMonthKey(m.monthKey);
                    setDateFilter('');
                    setMobileTab('ledger');
                  }}
                  className={`relative w-full rounded-2xl px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    selected ? '' : 'hover:bg-canvas/80'
                  }`}
                >
                  {selected && (
                    <motion.div
                      layoutId="expenses-month-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-2xl bg-rose-50 dark:bg-rose-500/15"
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        selected
                          ? 'text-rose-900 dark:text-rose-200'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {m.monthName}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      {m.count} {m.count === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                  <div className="relative z-10 mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400 font-mono">{selectedYear}</span>
                    <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                      {formatINR(m.totalAmount)}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* RIGHT PANE: Monthly Expenses Ledger */}
        <section
          className={`${
            mobileTab === 'ledger' ? 'flex flex-1 min-h-0' : 'hidden'
          } lg:flex flex-col flex-1 min-w-0 rounded-none lg:rounded-3xl bg-surface shadow-sm overflow-hidden`}
        >
          {/* Sticky Ledger Header */}
          <div className="shrink-0 sticky top-0 z-10 bg-surface border-b border-zinc-200/50 dark:border-zinc-800/50 px-4 sm:px-5 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                    {activeMonth?.monthName || monthKey} {selectedYear}
                  </h2>
                  <Badge variant="neutral">{data.expenses.length} entries</Badge>
                </div>
                <p className="text-xs text-zinc-400">
                  Today&apos;s Expenses: <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">{formatINR(data.todayTotal)}</span>
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Month Total
                  </p>
                  <RollingNumber
                    value={data.totalAmount}
                    className="text-lg font-bold text-rose-600 dark:text-rose-400"
                  />
                </div>
                <Link href="/reconciliation" className="hidden sm:inline-flex">
                  <Button size="sm" variant="outline">
                    Cash-End
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Button size="sm" onClick={openAdd} className="hidden sm:inline-flex">
                  <Plus className="h-3.5 w-3.5" />
                  Add Expense
                </Button>
              </div>
            </div>

            {/* Search, Date & Category Filters */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search notes or category..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-8 rounded-xl bg-canvas pl-8 pr-3 text-xs text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                <input
                  type="date"
                  aria-label="Filter by specific date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="h-8 rounded-xl bg-canvas px-2.5 text-[11px] font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none cursor-pointer"
                />
                {hasFilters && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setDateFilter('');
                      setCategoryFilter('ALL');
                      setSearch('');
                    }}
                    className="h-8 px-2 text-xs"
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['ALL', ...EXPENSE_CATEGORIES].map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-600 text-white'
                        : 'bg-canvas text-zinc-600 dark:text-zinc-300 hover:bg-muted'
                    }`}
                  >
                    {cat === 'ALL' ? 'All' : cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Monthly Expense Rows */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 pt-0 pb-2.5 space-y-2.5">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={monthKey}
                initial={{ opacity: 0.4, y: 6, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                className="space-y-2.5"
              >
                {groupedDays.length === 0 ? (
                  <div className="py-12">
                    {hasFilters ? (
                      <EmptyState
                        icon={<Search className="h-5 w-5" />}
                        title="No matching expenses"
                        description="No expenses matched your filters in this month."
                        action={
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDateFilter('');
                              setCategoryFilter('ALL');
                              setSearch('');
                            }}
                          >
                            Reset Filters
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        icon={<Receipt className="h-5 w-5" />}
                        title={`No expenses in ${activeMonth?.monthName || monthKey}`}
                        description="Record operational, utility, or miscellaneous expenses for this month. Cash-End balances update automatically."
                        action={
                          <Button size="sm" onClick={openAdd}>
                            <Plus className="h-3.5 w-3.5" />
                            Add First Expense
                          </Button>
                        }
                      />
                    )}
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
                            {group.items.length}
                          </span>
                          <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                            -{formatINR(group.total)}
                          </span>
                        </div>
                      </div>

                      <div>
                        {group.items.map((exp) => (
                          <div
                            key={exp._id}
                            className="group flex items-center justify-between gap-2 px-2.5 py-1.5 sm:py-2 border-b border-zinc-200/50 dark:border-zinc-800/50 last:border-b-0 hover:bg-muted/40 rounded-lg transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="hidden sm:inline font-mono text-[11px] text-zinc-400 shrink-0">
                                {exp.expenseId}
                              </span>
                              <Badge variant="info">{exp.category}</Badge>
                              {exp.afterClosing && (
                                <Badge variant="warning">After Closing</Badge>
                              )}
                              <span className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {exp.notes || '—'}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => openEdit(exp)}
                                  aria-label="Edit expense"
                                  className="p-1 rounded-lg text-zinc-400 hover:bg-muted hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await confirmDialog({
                                      title: 'Delete Expense?',
                                      description: `Remove ${exp.expenseId} (${formatINR(exp.amount)}) and recalculate Cash-End balances?`,
                                      confirmLabel: 'Delete Expense',
                                      variant: 'danger',
                                    });
                                    if (ok) deleteMutation.mutate(exp._id);
                                  }}
                                  aria-label="Delete expense"
                                  className="p-1 rounded-lg text-zinc-400 hover:bg-muted hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <span className="font-mono text-[13px] font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                                -{formatINR(exp.amount)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </div>

      {/* Add / Edit Expense Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        isDirty={!!expAmount || !!expNotes}
        title={editingExpense ? `Edit Expense — ${editingExpense.expenseId}` : 'Add Expense'}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setApiError(null);
            const amt = Number(expAmount);
            if (!expAmount || isNaN(amt) || amt <= 0) {
              setFormErrors({ expAmount: 'Enter a valid expense amount greater than ₹0' });
              return;
            }
            setFormErrors({});
            if (editingExpense) {
              updateMutation.mutate({
                id: editingExpense._id,
                payload: { category: expCategory, amount: amt, notes: expNotes },
              });
            } else {
              createMutation.mutate({
                date: expDate || todayStr,
                category: expCategory,
                amount: amt,
                notes: expNotes,
              });
            }
          }}
          className="space-y-4"
        >
          <Alert variant="error" message={apiError} />
          {!editingExpense && (
            <Input
              label="Date"
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
            />
          )}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Category
            </label>
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="w-full h-10 rounded-xl bg-canvas px-3 text-sm text-zinc-950 dark:text-zinc-50 ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] focus:outline-none focus:ring-2 focus:ring-rose-500/40 capitalize"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c} className="bg-surface capitalize">
                  {c}
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="1"
            value={expAmount}
            onChange={(e) => {
              setExpAmount(e.target.value);
              if (formErrors.expAmount) setFormErrors({});
            }}
            error={formErrors.expAmount}
            autoFocus
          />
          <Input
            label="Notes"
            value={expNotes}
            onChange={(e) => setExpNotes(e.target.value)}
            placeholder="e.g., Electricity bill, packaging, tea"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={createMutation.isPending || updateMutation.isPending}
            >
              {editingExpense ? 'Update Expense' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
