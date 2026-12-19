import { DayBookService } from '@/server/services/DayBookService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok, created } from '@/server/utils/ApiResponse';
import { CreateBillerSchema } from '@/shared/schemas';
import { getCurrentMonthIST } from '@/server/utils/dateUtils';

const service = new DayBookService();

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const monthKey = req.nextUrl.searchParams.get('monthKey') || getCurrentMonthIST();
  const data = await service.getBillersWithMonthStats(monthKey);
  return ok(data);
});

export const POST = withApiHandler(
  { auth: true, schema: CreateBillerSchema },
  async ({ body }) => {
    const biller = await service.createBiller(body);
    return created(biller, 'Billing person added');
  }
);
