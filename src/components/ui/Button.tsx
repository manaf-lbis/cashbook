'use client';

import React from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  children?: React.ReactNode;
}

const variants = {
  primary:
    'bg-emerald-600 text-white font-semibold hover:bg-emerald-500 shadow-md shadow-emerald-600/20',
  secondary:
    'bg-muted text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200/80 dark:hover:bg-zinc-800',
  danger:
    'bg-rose-600 text-white font-semibold hover:bg-rose-500 shadow-md shadow-rose-600/20',
  ghost:
    'bg-transparent text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-zinc-950 dark:hover:text-zinc-50',
  outline:
    'bg-surface text-zinc-800 dark:text-zinc-200 hover:bg-muted shadow-sm ring-1 ring-zinc-950/[0.07] dark:ring-white/[0.08]',
};

const sizes = {
  sm: 'h-9 px-3.5 text-xs rounded-xl',
  md: 'min-h-[44px] sm:h-10 px-4 text-xs sm:text-sm rounded-xl',
  lg: 'min-h-[48px] px-5 text-sm rounded-2xl',
};

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <motion.button
      whileHover={disabled || isLoading ? undefined : { scale: 1.02 }}
      whileTap={disabled || isLoading ? undefined : { scaleX: 1.04, scaleY: 0.94 }}
      transition={{ type: 'spring', stiffness: 500, damping: 24 }}
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center gap-2 font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </motion.button>
  );
}
