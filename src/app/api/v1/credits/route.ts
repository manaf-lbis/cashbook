import { CreditService } from '@/server/services/CreditService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new CreditService();

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const status = req.nextUrl.searchParams.get('status');
  const filter: Record<string, unknown> = {};
  if (status && status !== 'ALL') filter.status = status;

  const [credits, totalReceivables] = await Promise.all([
    service.getAllCredits(filter),
    service.getTotalReceivables(),
  ]);
  return ok({ credits, totalReceivables });
});
