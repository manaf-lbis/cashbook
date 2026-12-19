import { PayableService } from '@/server/services/PayableService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { created } from '@/server/utils/ApiResponse';
import { BorrowPayableSchema } from '@/shared/schemas';

const service = new PayableService();

export const POST = withApiHandler(
  { auth: true, schema: BorrowPayableSchema },
  async ({ body }) => {
    const payable = await service.borrowFunds(body);
    return created(payable, 'Payable recorded');
  }
);
