'use client';

import React from 'react';
import Link from 'next/link';
import { FileQuestion, Home } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl bg-surface p-8 text-center shadow-xl ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-zinc-600 dark:text-zinc-300">
          <FileQuestion className="h-7 w-7" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-zinc-400">
          404 · Not Found
        </p>
        <h1 className="mt-1.5 text-xl font-bold text-zinc-950 dark:text-zinc-50">
          Page not found
        </h1>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          The ledger page you requested does not exist or has been moved.
        </p>
        <div className="mt-6 flex justify-center">
          <Link href="/">
            <Button>
              <Home className="h-4 w-4" />
              Back to Overview
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
