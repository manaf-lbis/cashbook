'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SuccessCheckmark } from '@/components/ui/SuccessCheckmark';
import { NetworkSyncProvider } from '@/components/providers/NetworkSyncProvider';

type ToastVariant = 'success' | 'error' | 'info' | 'warning';
type ThemeMode = 'light' | 'dark';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
}

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
}

interface ConfirmContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const ThemeContext = createContext<ThemeContextValue | null>(null);
const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within Providers');
  return ctx;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within Providers');
  return ctx;
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within Providers');
  return ctx.confirm;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  const [theme, setTheme] = useState<ThemeMode>('light');

  useEffect(() => {
    const saved = localStorage.getItem('cashbook_theme') as ThemeMode | null;
    const initial: ThemeMode = saved === 'dark' ? 'dark' : 'light';
    setTheme(initial);
    document.documentElement.classList.toggle('dark', initial === 'dark');
  }, []);

  const toggleTheme = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
      const applyTheme = () => {
        localStorage.setItem('cashbook_theme', next);
        document.documentElement.classList.toggle('dark', next === 'dark');
        setTheme(next);
      };

      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!doc.startViewTransition || reducedMotion) {
        applyTheme();
        return;
      }

      let x = window.innerWidth - 36;
      let y = 28;
      if (e?.currentTarget) {
        const rect = e.currentTarget.getBoundingClientRect();
        x = rect.left + rect.width / 2;
        y = rect.top + rect.height / 2;
      }

      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = doc.startViewTransition(() => {
        applyTheme();
      });

      transition.ready.then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 500,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      });
    },
    [theme]
  );

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, variant: ToastVariant = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  // Custom Confirm Dialog state
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const confirmResolveRef = useRef<((val: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    setConfirmState(options);
    return new Promise<boolean>((resolve) => {
      confirmResolveRef.current = resolve;
    });
  }, []);

  const handleConfirmResult = useCallback((result: boolean) => {
    setConfirmState(null);
    if (confirmResolveRef.current) {
      confirmResolveRef.current(result);
      confirmResolveRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleConfirmResult(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmState, handleConfirmResult]);

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider value={{ theme, toggleTheme }}>
        <ToastContext.Provider value={{ showToast }}>
          <ConfirmContext.Provider value={{ confirm }}>
            <NetworkSyncProvider>{children}</NetworkSyncProvider>

            {/* Animated Custom Toasts */}
            <div
              aria-live="polite"
              className="fixed bottom-20 right-4 z-[100] flex flex-col gap-2 sm:bottom-6 max-w-sm w-full pointer-events-none px-4 sm:px-0"
            >
              <AnimatePresence>
                {toasts.map((t) => (
                  <motion.div
                    key={t.id}
                    initial={{ opacity: 0, y: 16, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 24, scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className={`pointer-events-auto relative overflow-hidden flex items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-xl backdrop-blur-md bg-surface ring-1 ${
                      t.variant === 'success'
                        ? 'ring-emerald-500/30 text-zinc-900 dark:text-zinc-100'
                        : t.variant === 'error'
                        ? 'ring-rose-500/35 text-rose-700 dark:text-rose-200'
                        : t.variant === 'warning'
                        ? 'ring-amber-500/35 text-amber-800 dark:text-amber-200'
                        : 'ring-blue-500/30 text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {t.variant === 'success' && <SuccessCheckmark className="h-4 w-4 mt-0.5" />}
                    {t.variant === 'error' && (
                      <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                    )}
                    {t.variant === 'warning' && (
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    {t.variant === 'info' && (
                      <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                    )}
                    <span className="flex-1 text-xs sm:text-sm font-medium leading-snug">
                      {t.message}
                    </span>
                    <button
                      type="button"
                      onClick={() => dismiss(t.id)}
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="Dismiss notification"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <motion.div
                      initial={{ scaleX: 1 }}
                      animate={{ scaleX: 0 }}
                      transition={{ duration: 4, ease: 'linear' }}
                      style={{ transformOrigin: 'left' }}
                      className={`absolute bottom-0 inset-x-0 h-0.5 ${
                        t.variant === 'success'
                          ? 'bg-emerald-500'
                          : t.variant === 'error'
                          ? 'bg-rose-500'
                          : t.variant === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-blue-500'
                      }`}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* Custom Themed Confirmation Dialog */}
            <AnimatePresence>
              {confirmState && (
                <div
                  className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4"
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="confirm-title"
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => handleConfirmResult(false)}
                    className="fixed inset-0 bg-zinc-950/50 dark:bg-black/75 backdrop-blur-sm"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 24, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 12, scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="relative z-10 w-full max-w-sm rounded-t-3xl sm:rounded-2xl bg-surface p-6 shadow-2xl ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1]"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                          confirmState.variant === 'danger'
                            ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                            : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                        }`}
                      >
                        <AlertTriangle className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3
                          id="confirm-title"
                          className="text-base font-bold text-zinc-950 dark:text-zinc-50"
                        >
                          {confirmState.title}
                        </h3>
                        {confirmState.description && (
                          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            {confirmState.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-6 flex items-center justify-end gap-2.5">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => handleConfirmResult(false)}
                      >
                        {confirmState.cancelLabel || 'Cancel'}
                      </Button>
                      <Button
                        type="button"
                        variant={confirmState.variant === 'danger' ? 'danger' : 'primary'}
                        onClick={() => handleConfirmResult(true)}
                      >
                        {confirmState.confirmLabel || 'Confirm'}
                      </Button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </ConfirmContext.Provider>
        </ToastContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
    </MotionConfig>
  );
}
