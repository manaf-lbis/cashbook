'use client';

import React from 'react';
import { ServerCrash, RotateCcw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-zinc-900 p-8 text-center shadow-xl ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
            <ServerCrash className="h-7 w-7" />
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-rose-600">
            500 · Critical Error
          </p>
          <h1 className="mt-1.5 text-xl font-bold">Application Unavailable</h1>
          <p className="mt-2 text-xs text-zinc-500 leading-relaxed">
            {error.message || 'A critical system error occurred.'}
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Reload App
          </button>
        </div>
      </body>
    </html>
  );
}
