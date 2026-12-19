import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { OverrideClosingSchema } from '@/server/validators/reconciliation.validator';

export const PATCH = withApiHandler(
  { auth: true, schema: OverrideClosingSchema },
  async ({ body }) => {
    const updated = await CashReconciliationService.overrideClosingCash(body);
    return ok(updated, 'Closing cash override applied');
  }
);
