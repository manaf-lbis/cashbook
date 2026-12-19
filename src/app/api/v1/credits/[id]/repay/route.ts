import { CreditService } from '@/server/services/CreditService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { RepayCreditSchema } from '@/shared/schemas';

const service = new CreditService();

export const POST = withApiHandler(
  { auth: true, objectIdParams: ['id'], schema: RepayCreditSchema },
  async ({ params, body }) => {
    const credit = await service.collectRepayment(params.id, body);
    return ok(credit, 'Repayment recorded');
  }
);
