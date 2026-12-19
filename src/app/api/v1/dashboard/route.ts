import { DashboardService } from '@/server/services/DashboardService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new DashboardService();

export const GET = withApiHandler({ auth: true }, async () => {
  const summary = await service.getDashboardSummary();
  return ok(summary);
});
