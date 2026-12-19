'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { WifiOff, RefreshCw, Gauge } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { useToast } from '@/components/providers/Providers';

export interface QueuedMutation {
  id: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  url: string;
  body?: unknown;
  label: string;
  createdAt: number;
}

const STORAGE_KEY = 'cashbook_sync_queue';

interface NetworkSyncContextValue {
  isOnline: boolean;
  isSlowNetwork: boolean;
  queue: QueuedMutation[];
  isSyncing: boolean;
  enqueueMutation: (item: Omit<QueuedMutation, 'id' | 'createdAt'>) => void;
  syncNow: () => Promise<void>;
}

const NetworkSyncContext = createContext<NetworkSyncContextValue | null>(null);

export function useNetworkSync() {
  const ctx = useContext(NetworkSyncContext);
  if (!ctx) throw new Error('useNetworkSync must be used within NetworkSyncProvider');
  return ctx;
}

export function NetworkSyncProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [isOnline, setIsOnline] = useState(true);
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);
  const [queue, setQueue] = useState<QueuedMutation[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  // Load persisted queue & attach online/offline listeners
  useEffect(() => {
    setIsOnline(navigator.onLine);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setQueue(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const conn = (navigator as Navigator & { connection?: { effectiveType?: string; addEventListener?: (t: string, cb: () => void) => void; removeEventListener?: (t: string, cb: () => void) => void } }).connection;
    const checkSpeed = () => {
      const eff = conn?.effectiveType;
      setIsSlowNetwork(eff === 'slow-2g' || eff === '2g');
    };
    checkSpeed();
    conn?.addEventListener?.('change', checkSpeed);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      conn?.removeEventListener?.('change', checkSpeed);
    };
  }, []);

  const persistQueue = useCallback((next: QueuedMutation[]) => {
    setQueue(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const enqueueMutation = useCallback(
    (item: Omit<QueuedMutation, 'id' | 'createdAt'>) => {
      const entry: QueuedMutation = {
        ...item,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
      };
      setQueue((prev) => {
        const next = [...prev, entry];
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      showToast(`Offline: "${item.label}" queued for sync`, 'warning');
    },
    [showToast]
  );

  const syncNow = useCallback(async () => {
    if (!navigator.onLine || isSyncing || queue.length === 0) return;
    setIsSyncing(true);
    const remaining: QueuedMutation[] = [];
    let syncedCount = 0;

    for (const item of queue) {
      try {
        if (item.method === 'POST') {
          await apiClient.post(item.url, item.body);
        } else if (item.method === 'PATCH') {
          await apiClient.patch(item.url, item.body);
        } else if (item.method === 'DELETE') {
          await apiClient.delete(item.url);
        }
        syncedCount += 1;
      } catch {
        remaining.push(item);
      }
    }

    persistQueue(remaining);
    setIsSyncing(false);

    if (syncedCount > 0) {
      queryClient.invalidateQueries();
      showToast(`Synced ${syncedCount} queued ${syncedCount === 1 ? 'change' : 'changes'}`, 'success');
    }
  }, [isSyncing, queue, persistQueue, queryClient, showToast]);

  // Auto-replay queue when back online
  useEffect(() => {
    if (isOnline && queue.length > 0 && !isSyncing) {
      syncNow();
    }
  }, [isOnline, queue.length, isSyncing, syncNow]);

  return (
    <NetworkSyncContext.Provider
      value={{ isOnline, isSlowNetwork, queue, isSyncing, enqueueMutation, syncNow }}
    >
      {children}
    </NetworkSyncContext.Provider>
  );
}

export function SyncStatusBanner() {
  const { isOnline, isSlowNetwork, queue, isSyncing, syncNow } = useNetworkSync();
  const visible = !isOnline || isSlowNetwork || queue.length > 0;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ type: 'spring', stiffness: 420, damping: 30 }}
          className={`px-4 py-2 text-xs font-medium flex items-center justify-between gap-3 ${
            !isOnline
              ? 'bg-rose-600 text-white'
              : queue.length > 0
              ? 'bg-amber-500 text-zinc-950'
              : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {!isOnline ? (
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Gauge className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              {!isOnline
                ? `You are offline${
                    queue.length > 0
                      ? ` · ${queue.length} ${queue.length === 1 ? 'change' : 'changes'} queued`
                      : ' · Changes will queue automatically'
                  }`
                : queue.length > 0
                ? `${queue.length} pending ${queue.length === 1 ? 'change' : 'changes'} waiting to sync`
                : 'Slow network detected · Responses may take longer'}
            </span>
          </div>

          {isOnline && queue.length > 0 && (
            <button
              type="button"
              onClick={syncNow}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-black/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/25 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing...' : 'Sync Now'}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
