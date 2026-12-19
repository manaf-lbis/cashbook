import { AuthService } from '@/server/services/AuthService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';

export const GET = withApiHandler({ auth: true }, async ({ user }) => {
  const currentUser = await AuthService.getCurrentUser(user!.userId);
  return ok(currentUser);
});
