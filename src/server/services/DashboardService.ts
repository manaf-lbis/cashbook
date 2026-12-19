import dayjs from 'dayjs';
import { AccountRepository } from '@/server/repositories/AccountRepository';
import { CreditRepository } from '@/server/repositories/CreditRepository';
import { PayableRepository } from '@/server/repositories/PayableRepository';
import { ExpenseRepository } from '@/server/repositories/ExpenseRepository';
import type {
  IAccountSummaryRepository,
  ICreditSummaryRepository,
  IExpenseSummaryRepository,
  IPayableSummaryRepository,
} from '@/server/repositories/interfaces';
import { getTodayIST, TIMEZONE } from '@/server/utils/dateUtils';

export class DashboardService {
  constructor(
    private readonly accountRepo: IAccountSummaryRepository = new AccountRepository(),
    private readonly creditRepo: ICreditSummaryRepository = new CreditRepository(),
    private readonly payableRepo: IPayableSummaryRepository = new PayableRepository(),
    private readonly expenseRepo: IExpenseSummaryRepository = new ExpenseRepository()
  ) {}

  async getDashboardSummary() {
    const todayStr = getTodayIST();
    const startOfMonth = dayjs().tz(TIMEZONE).startOf('month').toDate();
    const endOfMonth = dayjs().tz(TIMEZONE).endOf('month').toDate();

    const [
      liquidity,
      totalReceivables,
      totalPayables,
      monthlyExpenses,
      categoryExpenses,
    ] = await Promise.all([
      this.accountRepo.getTotalLiquidity(),
      this.creditRepo.getTotalOutstandingReceivables(),
      this.payableRepo.getTotalOutstandingPayables(),
      this.expenseRepo.getTotalExpenses(startOfMonth, endOfMonth),
      this.expenseRepo.getCategoryBreakdown(startOfMonth, endOfMonth),
    ]);

    const netWorth = liquidity.totalLiquidity + totalReceivables - totalPayables;

    return {
      liquidity: {
        cashInHand: liquidity.cashInHand,
        bankBalancesTotal: liquidity.bankBalancesTotal,
        totalLiquidity: liquidity.totalLiquidity,
      },
      receivables: {
        totalOutstanding: totalReceivables,
      },
      payables: {
        totalOutstanding: totalPayables,
      },
      netPosition: netWorth,
      todayCashbook: {
        date: todayStr,
      },
      monthlyExpensesTotal: monthlyExpenses,
      categoryExpenses,
    };
  }
}
