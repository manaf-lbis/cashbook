import { PayableService } from '@/server/services/PayableService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new PayableService();

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const status = req.nextUrl.searchParams.get('status');
  const filter: Record<string, unknown> = {};
  if (status && status !== 'ALL') filter.status = status;

  const [payables, totalPayables] = await Promise.all([
    service.getAllPayables(filter),
    service.getTotalPayables(),
  ]);
  return ok({ payables, totalPayables });
});
