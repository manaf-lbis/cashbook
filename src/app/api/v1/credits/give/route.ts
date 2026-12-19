import { CreditService } from '@/server/services/CreditService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { created } from '@/server/utils/ApiResponse';
import { GiveCreditSchema } from '@/shared/schemas';

const service = new CreditService();

export const POST = withApiHandler(
  { auth: true, schema: GiveCreditSchema },
  async ({ body }) => {
    const credit = await service.giveCredit(body);
    return created(credit, 'Credit recorded');
  }
);
