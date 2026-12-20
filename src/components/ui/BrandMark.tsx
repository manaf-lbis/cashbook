'use client';

import React, { useId } from 'react';
import { motion } from 'framer-motion';

interface BrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  animated?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-7 w-7 rounded-lg',
  sm: 'h-8 w-8 rounded-xl',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
};

export function BrandMark({ size = 'md', animated = false, className = '' }: BrandMarkProps) {
  const gradId = useId();

  return (
    <motion.div
      whileHover={!animated ? { rotate: -5, scale: 1.06 } : undefined}
      animate={animated ? { scale: [1, 1.05, 1] } : undefined}
      transition={
        animated
          ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
          : { type: 'spring', stiffness: 400, damping: 18 }
      }
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-emerald-950/10 dark:ring-white/15 shadow-sm shadow-emerald-600/15 dark:shadow-emerald-600/25 ${SIZE_MAP[size]} ${className}`}
    >
      {animated && (
        <motion.span
          aria-hidden="true"
          animate={{ scale: [0.95, 1.35], opacity: [0.4, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
          className="absolute inset-0 rounded-2xl bg-emerald-400/35"
        />
      )}
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill={`url(#${gradId})`} />
        <path
          d="M24 19V45"
          stroke="#D1FAE5"
          strokeOpacity="0.6"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <motion.path
          d="M39 19H24C19.5817 19 16 22.5817 16 27V37C16 41.4183 19.5817 45 24 45H39"
          stroke="#FFFFFF"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={animated ? { pathLength: 0.4, opacity: 0.75 } : false}
          animate={animated ? { pathLength: [0.4, 1, 0.4], opacity: [0.75, 1, 0.75] } : undefined}
          transition={animated ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' } : undefined}
        />
        <path
          d="M32 27.5H46"
          stroke="#FFFFFF"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path
          d="M32 34H42"
          stroke="#D1FAE5"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <motion.circle
          cx="45"
          cy="41.5"
          r="3.25"
          fill="#A7F3D0"
          animate={animated ? { opacity: [0.55, 1, 0.55], scale: [0.85, 1.15, 0.85] } : undefined}
          transition={animated ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' } : undefined}
        />
      </svg>
    </motion.div>
  );
}

export function BrandLoadingScreen() {
  return (
    <div className="flex flex-col items-center justify-center py-8 gap-3 text-center">
      <BrandMark size="lg" animated />
      <div className="space-y-0.5">
        <p className="text-sm font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
          CSC CashBook
        </p>
        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          CSC Ammaveedu
        </p>
      </div>
    </div>
  );
}
