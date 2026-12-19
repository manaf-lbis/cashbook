import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { CashReconciliationService } from '@/server/services/CashReconciliationService';
import { OpenDaySchema } from '@/server/validators/reconciliation.validator';

export const POST = withApiHandler(
  { auth: true, schema: OpenDaySchema },
  async ({ body }) => {
    const opened = await CashReconciliationService.openDay(body);
    return ok(opened, 'Day Opened successfully', 201);
  }
);
