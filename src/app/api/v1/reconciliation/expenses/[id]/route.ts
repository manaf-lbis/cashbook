import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { UpdateExpenseSchema } from '@/server/validators/reconciliation.validator';

export const PATCH = withApiHandler(
  { auth: true, schema: UpdateExpenseSchema },
  async ({ params, body }) => {
    const updated = await CashReconciliationService.updateExpense(params.id, body);
    return ok(updated, 'Expense updated');
  }
);

export const DELETE = withApiHandler({ auth: true }, async ({ params }) => {
  await CashReconciliationService.deleteExpense(params.id);
  return ok(null, 'Expense deleted');
});
