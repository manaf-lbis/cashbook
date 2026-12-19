import { PayableService } from '@/server/services/PayableService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { UpdatePayableEntrySchema } from '@/shared/schemas';

const service = new PayableService();

export const PATCH = withApiHandler(
  { auth: true, objectIdParams: ['id', 'entryId'], schema: UpdatePayableEntrySchema },
  async ({ params, body }) => {
    const updated = await service.updatePayableEntry(params.id, params.entryId, body);
    return ok(updated, 'Payable entry updated');
  }
);

export const DELETE = withApiHandler(
  { auth: true, objectIdParams: ['id', 'entryId'] },
  async ({ params }) => {
    const updated = await service.deletePayableEntry(params.id, params.entryId);
    return ok(updated, 'Payable entry deleted');
  }
);
