'use client';

import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';

interface DiscrepancyInfoProps {
  message: string;
  align?: 'left' | 'right';
}

export function DiscrepancyInfo({ message, align = 'right' }: DiscrepancyInfoProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <motion.button
        type="button"
        whileHover={{ scale: 1.12 }}
        whileTap={{ scale: 0.9 }}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={message}
        aria-expanded={open}
        title={message}
        className="relative inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 cursor-pointer transition-colors"
      >
        {!open && (
          <motion.span
            aria-hidden="true"
            animate={{ scale: [1, 1.55, 1.55], opacity: [0.55, 0, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
            className="absolute inset-0 rounded-full bg-amber-500/40"
          />
        )}
        <motion.span
          animate={
            !open
              ? { rotate: [0, -8, 8, -5, 5, 0] }
              : { rotate: 0 }
          }
          transition={
            !open
              ? { duration: 2.6, repeat: Infinity, repeatDelay: 1.5, ease: 'easeInOut' }
              : { duration: 0.15 }
          }
          className="relative z-10 inline-flex"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            role="tooltip"
            className={`absolute top-full mt-1.5 z-50 w-60 rounded-xl bg-zinc-900 dark:bg-zinc-800 px-3 py-2 text-[11px] leading-relaxed text-zinc-100 shadow-xl ring-1 ring-white/10 ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
