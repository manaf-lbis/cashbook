'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, Home, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export default function ForbiddenPage() {
  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl bg-surface p-8 text-center shadow-xl ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400">
          403 · Access Denied
        </p>
        <h1 className="mt-1.5 text-xl font-bold text-zinc-950 dark:text-zinc-50">
          Unauthorized Access
        </h1>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          You don&apos;t have permission to view this resource or perform this action. Contact your store administrator if you believe this is a mistake.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link href="/">
            <Button variant="primary">
              <Home className="h-4 w-4" />
              Overview
            </Button>
          </Link>
          <Link href="/login">
            <Button variant="outline">
              <LogIn className="h-4 w-4" />
              Switch Account
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
