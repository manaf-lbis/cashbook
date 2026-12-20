'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  BookOpen,
  ArrowLeftRight,
  BarChart3,
  Calculator,
  Receipt,
  LogOut,
  Sun,
  Moon,
  Keyboard,
} from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatDate, getCurrentMonthISTClient, getTodayISTClient } from '@/lib/format';
import { useToast, useTheme } from '@/components/providers/Providers';
import { Modal } from '@/components/ui/Modal';
import { SyncStatusBanner } from '@/components/providers/NetworkSyncProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', mobileLabel: 'Home', icon: LayoutDashboard },
  { href: '/daybook', label: 'Day Book', mobileLabel: 'DayBook', icon: BookOpen },
  { href: '/payments', label: 'Payments', mobileLabel: 'Pay', icon: ArrowLeftRight },
  { href: '/expenses', label: 'Expenses', mobileLabel: 'Expense', icon: Receipt },
  { href: '/reconciliation', label: 'Cash-End', mobileLabel: 'CashEnd', icon: Calculator },
  { href: '/reports', label: 'Reports', mobileLabel: 'Reports', icon: BarChart3 },
];

interface UserProfile {
  id: string;
  username: string;
  email?: string;
  name: string;
  role: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (isTyping) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggleTheme();
      } else if (e.altKey && ['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        e.preventDefault();
        const item = NAV_ITEMS[Number(e.key) - 1];
        if (item) router.push(item.href);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [router, toggleTheme]);

  const { data: user } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => apiClient.get<UserProfile>('/api/v1/auth/me'),
  });

  const handleLogout = async () => {
    try {
      await apiClient.post('/api/v1/auth/logout');
      queryClient.clear();
      router.push('/login');
    } catch {
      showToast('Failed to sign out', 'error');
    }
  };

  const todayStr = getTodayISTClient();
  const currentMonthKey = getCurrentMonthISTClient();
  const currentYear = Number(currentMonthKey.split('-')[0]);
  const todayLabel = formatDate(todayStr, 'ddd, DD MMM YYYY');

  const prefetchRouteData = useCallback(
    (href: string) => {
      if (href === '/') {
        void queryClient.prefetchQuery({
          queryKey: ['dashboard'],
          queryFn: () => apiClient.get('/api/v1/dashboard'),
        });
        void queryClient.prefetchQuery({
          queryKey: ['reconciliation', 'home'],
          queryFn: () => apiClient.get('/api/v1/reconciliation?days=6'),
        });
      } else if (href === '/daybook') {
        void queryClient.prefetchQuery({
          queryKey: ['daybook', 'months', currentYear],
          queryFn: () => apiClient.get(`/api/v1/daybook/months?year=${currentYear}`),
        });
        void queryClient.prefetchQuery({
          queryKey: ['daybook', 'billers', currentMonthKey],
          queryFn: () => apiClient.get(`/api/v1/daybook/billers?monthKey=${currentMonthKey}`),
        });
      } else if (href === '/payments') {
        void queryClient.prefetchQuery({
          queryKey: ['payments', 'credits'],
          queryFn: () => apiClient.get('/api/v1/credits'),
        });
      } else if (href === '/expenses') {
        void queryClient.prefetchQuery({
          queryKey: ['expenses-book', currentMonthKey, currentYear, '', 'ALL', ''],
          queryFn: () =>
            apiClient.get(
              `/api/v1/reconciliation/expenses?monthKey=${currentMonthKey}&year=${currentYear}`
            ),
        });
      } else if (href === '/reconciliation') {
        void queryClient.prefetchQuery({
          queryKey: ['reconciliation', todayStr],
          queryFn: () => apiClient.get(`/api/v1/reconciliation?date=${todayStr}&days=14`),
        });
      } else if (href === '/reports') {
        const startOfMonth = `${currentMonthKey}-01`;
        void queryClient.prefetchQuery({
          queryKey: ['reports', 'sales', startOfMonth, todayStr],
          queryFn: () =>
            apiClient.get(`/api/v1/reports/sales?startDate=${startOfMonth}&endDate=${todayStr}`),
        });
      }
    },
    [queryClient, currentMonthKey, currentYear, todayStr]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      prefetchRouteData('/daybook');
      prefetchRouteData('/payments');
      prefetchRouteData('/expenses');
      prefetchRouteData('/reconciliation');
      prefetchRouteData('/reports');
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [prefetchRouteData]);
  const isFullHeightSplit =
    pathname === '/daybook' ||
    pathname === '/payments' ||
    pathname === '/expenses' ||
    pathname === '/reconciliation';
  const currentTitle = NAV_ITEMS.find((n) => n.href === pathname)?.label || 'CSC CashBook';

  return (
    <div className="bg-canvas text-zinc-950 dark:text-zinc-50 flex h-[100dvh] overflow-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:rounded-xl focus:bg-emerald-600 focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar — borderless surface separation */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-surface/80 backdrop-blur-xl z-30">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <motion.div
            whileHover={{ rotate: -6, scale: 1.06 }}
            transition={{ type: 'spring', stiffness: 400, damping: 18 }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-[11px] font-extrabold tracking-wide text-white shadow-md shadow-emerald-600/20"
          >
            CSC
          </motion.div>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
              CSC CashBook
            </span>
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              CSC Ammaveedu
            </span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => prefetchRouteData(item.href)}
                onFocus={() => prefetchRouteData(item.href)}
                onTouchStart={() => prefetchRouteData(item.href)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-zinc-950 dark:text-zinc-50 font-semibold'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-muted shadow-sm"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 shrink-0 ${
                    active ? 'text-emerald-600 dark:text-emerald-400' : ''
                  }`}
                />
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 space-y-2">
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={(e) => toggleTheme(e)}
            className="flex w-full items-center justify-between rounded-xl bg-canvas px-3.5 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-muted cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Moon className="h-3.5 w-3.5 text-blue-400" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              )}
              {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
            </span>
            <span className="text-[10px] text-zinc-400 font-mono">Switch</span>
          </motion.button>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-canvas px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {user?.name || 'Store Admin'}
              </p>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {user?.email || user?.username || 'Active'}
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-muted hover:text-rose-500 cursor-pointer transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div
        className={`flex-1 lg:pl-60 flex flex-col min-w-0 ${
          isFullHeightSplit ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
        }`}
      >
        <SyncStatusBanner />
        {/* Top Bar — clean, borderless */}
        <header className="sticky top-0 z-20 shrink-0 flex h-14 items-center justify-between gap-4 bg-canvas/85 backdrop-blur-xl px-4 sm:px-6">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-[10px] font-extrabold tracking-wide text-white">
              CSC
            </div>
            <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {currentTitle}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-mono text-[11px] shadow-sm ring-1 ring-zinc-950/[0.04] dark:ring-white/[0.06]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {todayLabel}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.08] hover:bg-muted cursor-pointer"
            >
              <Keyboard className="h-4 w-4" />
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-zinc-600 dark:text-zinc-300 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.08] hover:bg-muted cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-zinc-600" />
              )}
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-zinc-500 hover:text-rose-500 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.08] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </motion.button>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={
            isFullHeightSplit
              ? 'flex-1 flex flex-col min-h-0 overflow-hidden pb-[64px] lg:pb-0'
              : 'flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable]'
          }
        >
          <motion.div
            key={pathname}
            initial={{ opacity: 0.94, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className={
              isFullHeightSplit
                ? 'flex-1 flex flex-col min-h-0 overflow-hidden'
                : 'px-4 py-4 sm:px-6 sm:py-5 pb-24 lg:pb-8 max-w-7xl w-full mx-auto'
            }
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Bottom Navigation with Shared layoutId */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/90 backdrop-blur-xl px-2 py-1.5 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.4)]"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-6 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => prefetchRouteData(item.href)}
                onFocus={() => prefetchRouteData(item.href)}
                onTouchStart={() => prefetchRouteData(item.href)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="mobile-nav-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-emerald-500/10"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4" />
                <span className="relative z-10 text-[10px] tracking-tight leading-none px-0.5">
                  {item.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <Modal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard Shortcuts"
        subtitle="Navigate faster across CSC CashBook"
      >
        <div className="space-y-2.5 text-xs">
          {[
            { keys: 'Alt + 1', desc: 'Go to Overview' },
            { keys: 'Alt + 2', desc: 'Go to Day Book' },
            { keys: 'Alt + 3', desc: 'Go to Payments' },
            { keys: 'Alt + 4', desc: 'Go to Expenses Book' },
            { keys: 'Alt + 5', desc: 'Go to Cash-End Reconciliation' },
            { keys: 'Alt + 6', desc: 'Go to Reports' },
            { keys: 'N', desc: 'Record New Sale (on Day Book)' },
            { keys: 'T', desc: 'Toggle Light / Dark theme' },
            { keys: '?', desc: 'Show or hide this shortcuts guide' },
            { keys: 'Esc', desc: 'Close active modal or dialog' },
          ].map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between rounded-xl bg-canvas px-3.5 py-2.5"
            >
              <span className="text-zinc-700 dark:text-zinc-300">{s.desc}</span>
              <kbd className="rounded-lg bg-surface px-2 py-1 font-mono text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1]">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
