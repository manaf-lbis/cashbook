import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { CloseDaySchema } from '@/server/validators/reconciliation.validator';

export const POST = withApiHandler(
  { auth: true, schema: CloseDaySchema },
  async ({ body }) => {
    const closed = await CashReconciliationService.closeDay(body);
    return ok(closed, 'Day Closed successfully');
  }
);
