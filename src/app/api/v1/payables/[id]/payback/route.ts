import { PayableService } from '@/server/services/PayableService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { PayBackPayableSchema } from '@/shared/schemas';

const service = new PayableService();

export const POST = withApiHandler(
  { auth: true, objectIdParams: ['id'], schema: PayBackPayableSchema },
  async ({ params, body }) => {
    const payable = await service.payBackPending(params.id, body);
    return ok(payable, 'Payment recorded');
  }
);
