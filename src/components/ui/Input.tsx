'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, id, className = '', ...props }, ref) => {
    const inputId = id || props.name;
    return (
      <motion.div
        key={error ? `err-${error}` : 'ok'}
        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
        transition={{ duration: 0.35, ease: 'easeInOut' }}
        className="space-y-1.5"
      >
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`w-full min-h-[42px] sm:h-10 rounded-xl border bg-surface px-3.5 text-sm text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-all focus:outline-none focus:ring-2 ${
            error
              ? 'border-rose-500 ring-2 ring-rose-500/20 focus:ring-rose-500/40 focus:border-rose-500'
              : 'border-border hover:border-zinc-300 dark:hover:border-zinc-700 focus:ring-emerald-500/30 focus:border-emerald-500'
          } ${className}`}
          {...props}
        />
        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="text-xs font-medium text-rose-500"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>
        {!error && hint && <p className="text-xs text-zinc-500">{hint}</p>}
      </motion.div>
    );
  }
);

Input.displayName = 'Input';
