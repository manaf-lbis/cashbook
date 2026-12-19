import { DayBookService } from '@/server/services/DayBookService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new DayBookService();

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const yearParam = req.nextUrl.searchParams.get('year');
  const year = yearParam ? parseInt(yearParam, 10) : undefined;
  const months = await service.getMonthsList(year);
  return ok(months);
});
