import { CreditService } from '@/server/services/CreditService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { UpdateCreditEntrySchema } from '@/shared/schemas';

const service = new CreditService();

export const PATCH = withApiHandler(
  { auth: true, objectIdParams: ['id', 'entryId'], schema: UpdateCreditEntrySchema },
  async ({ params, body }) => {
    const updated = await service.updateCreditEntry(params.id, params.entryId, body);
    return ok(updated, 'Credit entry updated');
  }
);

export const DELETE = withApiHandler(
  { auth: true, objectIdParams: ['id', 'entryId'] },
  async ({ params }) => {
    const updated = await service.deleteCreditEntry(params.id, params.entryId);
    return ok(updated, 'Credit entry deleted');
  }
);
