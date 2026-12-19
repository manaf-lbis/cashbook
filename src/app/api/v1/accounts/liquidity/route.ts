import { AccountService } from '@/server/services/AccountService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new AccountService();

export const GET = withApiHandler({ auth: true }, async () => {
  const summary = await service.getLiquiditySummary();
  return ok(summary);
});
