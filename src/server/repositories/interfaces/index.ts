import type { SplitCategory } from '@/server/models/DailyCashLog';

export interface IAccountSummaryRepository {
  getTotalLiquidity(): Promise<{
    cashInHand: number;
    bankBalancesTotal: number;
    totalLiquidity: number;
  }>;
}

export interface ICreditSummaryRepository {
  getTotalOutstandingReceivables(): Promise<number>;
}

export interface IPayableSummaryRepository {
  getTotalOutstandingPayables(): Promise<number>;
}

export interface IExpenseSummaryRepository {
  getTotalExpenses(startDate: Date, endDate: Date): Promise<number>;
  getCategoryBreakdown(
    startDate: Date,
    endDate: Date
  ): Promise<Array<{ _id: string; totalAmount: number; count: number }>>;
}

export interface SplitPresetDTO {
  _id: string;
  category: SplitCategory;
  label: string;
}

export interface ISplitPresetRepository {
  findAllSorted(): Promise<SplitPresetDTO[]>;
  findByCategoryAndLabel(category: SplitCategory, label: string): Promise<SplitPresetDTO | null>;
  createPreset(category: SplitCategory, label: string): Promise<SplitPresetDTO>;
  deletePresetById(id: string): Promise<void>;
}
