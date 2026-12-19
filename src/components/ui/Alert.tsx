'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

type AlertVariant = 'error' | 'warning' | 'info' | 'success';

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  message?: string | null;
  className?: string;
}

const styles: Record<AlertVariant, { box: string; icon: React.ReactNode }> = {
  error: {
    box: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200/80 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/25',
    icon: <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />,
  },
  warning: {
    box: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25',
    icon: <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
  },
  info: {
    box: 'bg-blue-50 text-blue-800 ring-1 ring-blue-200/80 dark:bg-blue-500/10 dark:text-blue-200 dark:ring-blue-500/25',
    icon: <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />,
  },
  success: {
    box: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/25',
    icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />,
  },
};

export function Alert({ variant = 'error', title, message, className = '' }: AlertProps) {
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          role="alert"
          className={`flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-xs ${styles[variant].box} ${className}`}
        >
          {styles[variant].icon}
          <div className="space-y-0.5 min-w-0">
            {title && <p className="font-semibold">{title}</p>}
            <p className="leading-relaxed">{message}</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
