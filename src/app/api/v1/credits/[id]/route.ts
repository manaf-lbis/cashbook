import { CreditService } from '@/server/services/CreditService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new CreditService();

export const GET = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ params }) => {
    const credit = await service.getCreditById(params.id);
    return ok(credit);
  }
);
