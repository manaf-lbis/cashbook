import { AccountService } from '@/server/services/AccountService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok, created } from '@/server/utils/ApiResponse';
import { CreateAccountSchema } from '@/shared/schemas';

const service = new AccountService();

export const GET = withApiHandler({ auth: true }, async () => {
  const accounts = await service.getAllAccounts();
  return ok(accounts);
});

export const POST = withApiHandler(
  { auth: true, schema: CreateAccountSchema },
  async ({ body }) => {
    const account = await service.createAccount(body);
    return created(account, 'Account created');
  }
);
