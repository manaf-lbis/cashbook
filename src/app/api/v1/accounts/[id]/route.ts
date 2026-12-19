import { AccountService } from '@/server/services/AccountService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

const service = new AccountService();

export const GET = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ params }) => {
    const account = await service.getAccountById(params.id);
    return ok(account);
  }
);

export const PATCH = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ params, body }) => {
    const updated = await service.updateAccount(params.id, body as Record<string, unknown>);
    return ok(updated, 'Account updated');
  }
);

export const DELETE = withApiHandler(
  { auth: true, objectIdParams: ['id'] },
  async ({ params }) => {
    const deleted = await service.deleteAccount(params.id);
    return ok(deleted, 'Account deactivated');
  }
);
