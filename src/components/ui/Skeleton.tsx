import React from 'react';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`rounded-2xl skeleton-shimmer ${className}`} />;
}

export function LedgerSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3"
        >
          <div className="space-y-1.5 flex-1">
            <Skeleton className="h-3.5 w-32 rounded-lg" />
            <Skeleton className="h-2.5 w-20 rounded-lg" />
          </div>
          <Skeleton className="h-4 w-16 rounded-lg shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44 rounded-xl" />
          <Skeleton className="h-3.5 w-64 rounded-lg" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-28 rounded-xl" />
          <Skeleton className="h-10 w-24 rounded-xl" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Skeleton className="h-36 rounded-3xl" />
        <Skeleton className="h-36 rounded-3xl" />
        <Skeleton className="h-36 rounded-3xl hidden lg:block" />
      </div>
      <Skeleton className="h-72 rounded-3xl" />
    </div>
  );
}
