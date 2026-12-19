import { DayBookService } from '@/server/services/DayBookService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { getCurrentMonthIST } from '@/server/utils/dateUtils';

const service = new DayBookService();

export const GET = withApiHandler(
  { auth: true, objectIdParams: ['billerId'] },
  async ({ req, params }) => {
    const sp = req.nextUrl.searchParams;
    const monthKey = sp.get('monthKey') || getCurrentMonthIST();
    const limitParam = sp.get('limit');
    const skipParam = sp.get('skip');
    const limit = limitParam ? Math.min(200, Math.max(1, Number(limitParam))) : undefined;
    const skip = skipParam ? Math.max(0, Number(skipParam)) : 0;

    const data = await service.getBillerEntries(params.billerId, monthKey, limit, skip);
    return ok(data);
  }
);
