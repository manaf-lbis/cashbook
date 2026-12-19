import { DayBookService } from '@/server/services/DayBookService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { UpdateDayBookEntrySchema } from '@/shared/schemas';

const service = new DayBookService();

export const PATCH = withApiHandler(
  { auth: true, objectIdParams: ['id'], schema: UpdateDayBookEntrySchema },
  async ({ params, body }) => {
    const updated = await service.updateSalesEntry(params.id, body);
    return ok(updated, 'Sales entry updated');
  }
);

export const DELETE = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ req, params }) => {
    const reason = req.nextUrl.searchParams.get('reason') || undefined;
    const deleted = await service.deleteSalesEntry(params.id, reason);
    return ok(deleted, 'Sales entry deleted');
  }
);
