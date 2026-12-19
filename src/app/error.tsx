'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { ServerCrash, RotateCcw, Home } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[App Error Boundary]', error);
  }, [error]);

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl bg-surface p-8 text-center shadow-xl ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
          <ServerCrash className="h-7 w-7" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-rose-600 dark:text-rose-400">
          500 · Server Error
        </p>
        <h1 className="mt-1.5 text-xl font-bold text-zinc-950 dark:text-zinc-50">
          Something went wrong
        </h1>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {error.message || 'An unexpected error occurred while rendering this view.'}
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-[11px] text-zinc-400">Ref: {error.digest}</p>
        )}
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button variant="primary" onClick={reset}>
            <RotateCcw className="h-4 w-4" />
            Try Again
          </Button>
          <Link href="/">
            <Button variant="outline">
              <Home className="h-4 w-4" />
              Overview
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
