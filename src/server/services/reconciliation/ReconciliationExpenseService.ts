import dayjs from 'dayjs';
import { ExpenseModel } from '@/server/models/Expense';
import {
  getStartOfDayIST,
  getEndOfDayIST,
  getTodayIST,
  TIMEZONE,
  parseEntryDate,
} from '@/server/utils/dateUtils';
import { ApiError } from '@/server/utils/ApiError';
import { ReconciliationLockService } from '../ReconciliationLockService';

export interface ReconciliationExpenseDTO {
  _id: string;
  expenseId: string;
  date: string;
  category: string;
  amount: number;
  notes: string;
  afterClosing?: boolean;
  createdAt: string;
}

export interface ExpenseBookQuery {
  monthKey?: string;
  year?: number;
  date?: string;
  category?: string;
  search?: string;
  limit?: number;
}

export interface ExpenseBookResult {
  monthKey: string;
  year: number;
  months: Array<{ monthKey: string; monthName: string; totalAmount: number; count: number }>;
  expenses: ReconciliationExpenseDTO[];
  totalAmount: number;
  todayTotal: number;
}

function validateDateStr(dateStr: string): void {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw ApiError.badRequest('Invalid date format. Expected YYYY-MM-DD');
  }
}

function mapExpenseRow(row: {
  _id: { toString(): string };
  expenseDate?: string;
  date: Date;
  category: string;
  amount: number;
  remarks?: string;
  title?: string;
  afterClosing?: boolean;
  createdAt: Date;
}): ReconciliationExpenseDTO {
  const id = row._id.toString();
  return {
    _id: id,
    expenseId: `EXP-${id.slice(-6).toUpperCase()}`,
    date: row.expenseDate || dayjs(row.date).tz(TIMEZONE).format('YYYY-MM-DD'),
    category: row.category,
    amount: row.amount,
    notes: row.remarks || row.title || '',
    afterClosing: !!row.afterClosing,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export interface ReconciliationLifecycleHooks {
  ensureDayLog: (dateStr: string) => Promise<unknown>;
  cascadeForward: (dateStr: string) => Promise<void>;
}

export class ReconciliationExpenseService {
  static async listForDate(dateStr: string): Promise<ReconciliationExpenseDTO[]> {
    validateDateStr(dateStr);
    const startOfDay = getStartOfDayIST(dateStr);
    const endOfDay = getEndOfDayIST(dateStr);

    const rows = await ExpenseModel.find({
      isDeleted: { $ne: true },
      $or: [
        { expenseDate: dateStr },
        {
          expenseDate: { $exists: false },
          date: { $gte: startOfDay, $lte: endOfDay },
        },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    return rows.map(mapExpenseRow);
  }

  static async listBook(params?: ExpenseBookQuery): Promise<ExpenseBookResult> {
    const todayStr = getTodayIST();
    const defaultMonthKey = todayStr.slice(0, 7);
    const monthKey =
      params?.monthKey && /^\d{4}-\d{2}$/.test(params.monthKey)
        ? params.monthKey
        : defaultMonthKey;
    const year =
      params?.year && params.year >= 2020 && params.year <= 2100
        ? params.year
        : Number(monthKey.slice(0, 4));

    const yearStart = getStartOfDayIST(`${year}-01-01`);
    const yearEnd = getEndOfDayIST(`${year}-12-31`);

    const monthStartStr = `${monthKey}-01`;
    const monthEndStr = dayjs.tz(monthStartStr, TIMEZONE).endOf('month').format('YYYY-MM-DD');
    const monthStart = getStartOfDayIST(monthStartStr);
    const monthEnd = getEndOfDayIST(monthEndStr);

    const query: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (params?.date) {
      validateDateStr(params.date);
      const startOfDay = getStartOfDayIST(params.date);
      const endOfDay = getEndOfDayIST(params.date);
      query.$or = [
        { expenseDate: params.date },
        { expenseDate: { $exists: false }, date: { $gte: startOfDay, $lte: endOfDay } },
      ];
    } else {
      query.$or = [
        { expenseDate: { $regex: `^${monthKey}-` } },
        { expenseDate: { $exists: false }, date: { $gte: monthStart, $lte: monthEnd } },
      ];
    }

    if (params?.category && params.category !== 'ALL') {
      query.category = params.category;
    }
    if (params?.search && params.search.trim()) {
      const escaped = params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const searchOr = [{ remarks: regex }, { title: regex }, { category: regex }];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchOr }];
        delete query.$or;
      } else {
        query.$or = searchOr;
      }
    }

    const limit = Math.min(Math.max(params?.limit || 200, 1), 500);
    const todayStart = getStartOfDayIST(todayStr);
    const todayEnd = getEndOfDayIST(todayStr);

    const [rows, todayAgg, yearRows] = await Promise.all([
      ExpenseModel.find(query)
        .sort({ expenseDate: -1, date: -1, createdAt: -1 })
        .limit(limit)
        .lean(),
      ExpenseModel.aggregate([
        {
          $match: {
            isDeleted: { $ne: true },
            $or: [
              { expenseDate: todayStr },
              { expenseDate: { $exists: false }, date: { $gte: todayStart, $lte: todayEnd } },
            ],
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      ExpenseModel.find({
        isDeleted: { $ne: true },
        $or: [
          { expenseDate: { $regex: `^${year}-` } },
          { expenseDate: { $exists: false }, date: { $gte: yearStart, $lte: yearEnd } },
        ],
      })
        .select('amount expenseDate date')
        .lean(),
    ]);

    const monthMap = new Map<string, { totalAmount: number; count: number }>();
    for (let m = 1; m <= 12; m++) {
      const mk = `${year}-${String(m).padStart(2, '0')}`;
      monthMap.set(mk, { totalAmount: 0, count: 0 });
    }
    for (const r of yearRows) {
      const mk = (r.expenseDate || dayjs(r.date).tz(TIMEZONE).format('YYYY-MM-DD')).slice(0, 7);
      const bucket = monthMap.get(mk);
      if (bucket) {
        bucket.totalAmount += r.amount;
        bucket.count += 1;
      }
    }

    const months = Array.from(monthMap.entries()).map(([mk, stats]) => ({
      monthKey: mk,
      monthName: dayjs.tz(`${mk}-01`, TIMEZONE).format('MMMM'),
      totalAmount: stats.totalAmount,
      count: stats.count,
    }));

    const expenses = rows.map(mapExpenseRow);
    const totalAmount = expenses.reduce((sum, item) => sum + item.amount, 0);
    const todayTotal = Number(todayAgg[0]?.total || 0);

    return { monthKey, year, months, expenses, totalAmount, todayTotal };
  }

  static async create(
    dto: { date: string; category: string; amount: number; notes?: string },
    hooks: ReconciliationLifecycleHooks
  ): Promise<ReconciliationExpenseDTO> {
    validateDateStr(dto.date);
    const amount = Number(dto.amount);
    if (!amount || Number.isNaN(amount) || amount <= 0) {
      throw ApiError.badRequest('Expense amount must be greater than zero');
    }

    const category = (dto.category || 'operational').trim();
    const notes = (dto.notes || '').trim();
    const title = notes || `${category} expense`;
    const expDate = parseEntryDate(dto.date);
    await ReconciliationLockService.assertCanCreateEntry(expDate);
    const afterClosing = await ReconciliationLockService.isAfterClosing(expDate);

    if (!afterClosing) {
      await hooks.ensureDayLog(dto.date);
    }

    const created = await ExpenseModel.create({
      title,
      amount,
      category,
      date: expDate,
      expenseDate: dto.date,
      remarks: notes,
      afterClosing,
    });

    if (!afterClosing) {
      await hooks.cascadeForward(dto.date);
    }

    return mapExpenseRow(created);
  }

  static async update(
    id: string,
    dto: { category?: string; amount?: number; notes?: string },
    hooks: ReconciliationLifecycleHooks
  ): Promise<ReconciliationExpenseDTO> {
    const existing = await ExpenseModel.findById(id);
    if (!existing || existing.isDeleted) {
      throw ApiError.notFound('Expense not found');
    }
    await ReconciliationLockService.assertNotLocked(existing.date, existing.createdAt);

    if (dto.amount !== undefined) {
      const amt = Number(dto.amount);
      if (Number.isNaN(amt) || amt <= 0) {
        throw ApiError.badRequest('Expense amount must be greater than zero');
      }
      existing.amount = amt;
    }
    if (dto.category !== undefined) {
      existing.category = dto.category.trim() || 'operational';
    }
    if (dto.notes !== undefined) {
      const cleanNotes = dto.notes.trim();
      existing.remarks = cleanNotes;
      existing.title = cleanNotes || `${existing.category} expense`;
    }

    const dateStr =
      existing.expenseDate || dayjs(existing.date).tz(TIMEZONE).format('YYYY-MM-DD');
    existing.expenseDate = dateStr;
    await existing.save();

    await hooks.cascadeForward(dateStr);
    return mapExpenseRow(existing);
  }

  static async remove(id: string, hooks: ReconciliationLifecycleHooks): Promise<void> {
    const existing = await ExpenseModel.findById(id);
    if (!existing || existing.isDeleted) {
      throw ApiError.notFound('Expense not found');
    }
    await ReconciliationLockService.assertNotLocked(existing.date, existing.createdAt);

    const dateStr =
      existing.expenseDate || dayjs(existing.date).tz(TIMEZONE).format('YYYY-MM-DD');
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save();

    await hooks.cascadeForward(dateStr);
  }
}
