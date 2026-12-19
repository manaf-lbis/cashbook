import { AccountService } from '@/server/services/AccountService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { TransferFundsSchema } from '@/shared/schemas';

const service = new AccountService();

export const POST = withApiHandler(
  { auth: true, schema: TransferFundsSchema },
  async ({ body }) => {
    const result = await service.transferFunds(body);
    return ok(result, 'Transfer completed');
  }
);
