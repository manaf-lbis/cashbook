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

export const DELETE = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ params }) => {
    const deleted = await service.hardDeleteCreditParty(params.id);
    return ok(deleted, 'Party and all entries permanently deleted');
  }
);
