import { PayableService } from '@/server/services/PayableService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new PayableService();

export const GET = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ params }) => {
    const payable = await service.getPayableById(params.id);
    return ok(payable);
  }
);
