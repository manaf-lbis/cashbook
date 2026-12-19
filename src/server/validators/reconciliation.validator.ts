import { z } from 'zod';

export const SplitUpItemSchema = z.object({
  category: z.enum(['BANK', 'WALLET', 'HAND', 'OTHER']),
  label: z.string().min(1, 'Account / source label is required'),
  amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  notes: z.string().optional(),
});

export const OpenDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  splitItems: z.array(SplitUpItemSchema),
  notes: z.string().optional(),
});

export const CloseDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  splitItems: z.array(SplitUpItemSchema),
  notes: z.string().optional(),
});

export const UpdateOpeningSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  bank: z.coerce.number().min(0, 'Bank balance cannot be negative'),
  hand: z.coerce.number().min(0, 'Hand balance cannot be negative'),
  wallet: z.coerce.number().min(0, 'Wallet balance cannot be negative'),
  reason: z.string().optional(),
});

export const OverrideClosingSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  closingCash: z.coerce.number(),
  reason: z.string().optional(),
});

export const CreateExpenseSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  category: z.string().min(1, 'Category is required'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  notes: z.string().optional(),
});

export const UpdateExpenseSchema = z.object({
  category: z.string().min(1).optional(),
  amount: z.coerce.number().positive().optional(),
  notes: z.string().optional(),
});

export const CreatePresetSchema = z.object({
  category: z.enum(['BANK', 'WALLET', 'HAND', 'OTHER']),
  label: z.string().min(1, 'Label is required').max(40, 'Label too long'),
});
