'use client';

import React, { useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useConfirm } from '@/components/providers/Providers';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  layoutId?: string;
  instantExit?: boolean;
  isDirty?: boolean;
  panelRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

const widths = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
};

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidth = 'md',
  layoutId,
  instantExit = false,
  isDirty = false,
  panelRef,
  children,
}: ModalProps) {
  const confirmDialog = useConfirm();

  const handleClose = useCallback(async () => {
    if (isDirty) {
      const ok = await confirmDialog({
        title: 'Discard unsaved changes?',
        description: 'You have unsaved entries in this form. Closing now will discard them.',
        confirmLabel: 'Discard',
        variant: 'danger',
      });
      if (!ok) return;
    }
    onClose();
  }, [isDirty, confirmDialog, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, handleClose]);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: instantExit ? 0.12 : 0.18 }}
            className="fixed inset-0 z-50 bg-zinc-950/50 dark:bg-black/75 backdrop-blur-sm"
            onClick={handleClose}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isOpen && !instantExit && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <motion.div
              ref={panelRef}
              layoutId={layoutId}
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.85 }}
              className={`pointer-events-auto relative z-10 w-full ${widths[maxWidth]} max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface shadow-2xl ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1]`}
            >
              <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
                <div>
                  <h2 id="modal-title" className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
                  )}
                </div>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  type="button"
                  onClick={handleClose}
                  aria-label="Close modal"
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
              <div className="overflow-y-auto px-6 pb-6 pt-2">{children}</div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
