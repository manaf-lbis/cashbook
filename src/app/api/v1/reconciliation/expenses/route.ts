import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { CreateExpenseSchema } from '@/server/validators/reconciliation.validator';

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const { searchParams } = new URL(req.url);
  const monthKey = searchParams.get('monthKey') || undefined;
  const yearParam = searchParams.get('year');
  const year = yearParam ? Number(yearParam) : undefined;
  const date = searchParams.get('date') || undefined;
  const category = searchParams.get('category') || undefined;
  const search = searchParams.get('search') || undefined;
  const limit = Number(searchParams.get('limit') || 200);

  const data = await CashReconciliationService.listExpensesBook({
    monthKey,
    year,
    date,
    category,
    search,
    limit,
  });
  return ok(data);
});

export const POST = withApiHandler(
  { auth: true, schema: CreateExpenseSchema },
  async ({ body }) => {
    const expense = await CashReconciliationService.createExpense(body);
    return ok(expense, 'Expense recorded', 201);
  }
);
