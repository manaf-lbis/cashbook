import { AuthService } from '@/server/services/AuthService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { enforceRateLimit } from '@/server/lib/rateLimit';
import { ok } from '@/server/utils/ApiResponse';
import { SendOtpSchema } from '@/shared/schemas';

export const POST = withApiHandler({ auth: false, schema: SendOtpSchema }, async ({ req, body }) => {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  enforceRateLimit(`otp-send:${ip}:${body.email}`, 6, 60_000);

  const result = await AuthService.sendLoginOtp(body.email);
  return ok(result, result.message);
});
