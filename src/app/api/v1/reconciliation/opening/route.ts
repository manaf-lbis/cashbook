import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { UpdateOpeningSchema } from '@/server/validators/reconciliation.validator';

export const PATCH = withApiHandler(
  { auth: true, schema: UpdateOpeningSchema },
  async ({ body }) => {
    const updated = await CashReconciliationService.updateOpeningBalance(body);
    return ok(updated, 'Opening balance updated');
  }
);
