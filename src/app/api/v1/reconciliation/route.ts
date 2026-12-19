import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { CreateExpenseSchema } from '@/server/validators/reconciliation.validator';

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const { searchParams } = new URL(req.url);
  const date = searchParams.get('date') || undefined;
  const days = Math.min(Math.max(Number(searchParams.get('days') || 14), 1), 60);

  const data = await CashReconciliationService.getWorkspace(date, days);
  return ok(data);
});

export const POST = withApiHandler(
  { auth: true, schema: CreateExpenseSchema },
  async ({ body }) => {
    const expense = await CashReconciliationService.createExpense(body);
    return ok(expense, 'Expense recorded', 201);
  }
);
