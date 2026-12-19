import { DayBookService } from '@/server/services/DayBookService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { created } from '@/server/utils/ApiResponse';
import { CreateDayBookEntrySchema } from '@/shared/schemas';

const service = new DayBookService();

export const POST = withApiHandler(
  { auth: true, schema: CreateDayBookEntrySchema },
  async ({ body }) => {
    const entry = await service.createSalesEntry(body);
    return created(entry, 'Sales entry recorded');
  }
);
