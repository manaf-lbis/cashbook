import { FilterQuery } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { ExpenseModel, IExpense } from '@/server/models/Expense';

export class ExpenseRepository extends BaseRepository<IExpense> {
  constructor() {
    super(ExpenseModel);
  }

  async getExpensesWithDetails(
    filter: FilterQuery<IExpense> = {},
    limit = 50,
    skip = 0
  ): Promise<IExpense[]> {
    return await this._model
      .find(filter)
      .sort({ date: -1, createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('accountId', 'name type bankName')
      .exec();
  }

  async getCategoryBreakdown(
    startDate?: Date,
    endDate?: Date
  ): Promise<{ _id: string; totalAmount: number; count: number }[]> {
    const match: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (startDate || endDate) {
      const dateMatch: Record<string, Date> = {};
      if (startDate) dateMatch.$gte = startDate;
      if (endDate) dateMatch.$lte = endDate;
      match.date = dateMatch;
    }

    return await this._model.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$category',
          totalAmount: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalAmount: -1 } },
    ]);
  }

  async getTotalExpenses(startDate?: Date, endDate?: Date): Promise<number> {
    const match: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (startDate || endDate) {
      const dateMatch: Record<string, Date> = {};
      if (startDate) dateMatch.$gte = startDate;
      if (endDate) dateMatch.$lte = endDate;
      match.date = dateMatch;
    }

    const res = await this._model.aggregate([
      { $match: match },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);

    return res.length > 0 ? res[0].total : 0;
  }

  async distinctCategories(): Promise<string[]> {
    return await this._model.distinct('category', { isDeleted: { $ne: true } });
  }

  async getCategoryAggregates(): Promise<
    { _id: string; totalSpent: number; count: number; lastExpenseDate: Date | null }[]
  > {
    return await this._model.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $group: {
          _id: '$category',
          totalSpent: { $sum: '$amount' },
          count: { $sum: 1 },
          lastExpenseDate: { $max: '$date' },
        },
      },
    ]);
  }
}
