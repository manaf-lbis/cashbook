import { AuthService } from '@/server/services/AuthService';
import { withApiHandler, AUTH_COOKIE_NAME } from '@/server/lib/withApiHandler';
import { enforceRateLimit } from '@/server/lib/rateLimit';
import { ok } from '@/server/utils/ApiResponse';
import { VerifyOtpSchema } from '@/shared/schemas';

export const POST = withApiHandler(
  { auth: false, schema: VerifyOtpSchema },
  async ({ req, body }) => {
    const ip = req.headers.get('x-forwarded-for') || 'local';
    enforceRateLimit(`otp-verify:${ip}:${body.email}`, 10, 60_000);

    const result = await AuthService.verifyLoginOtp(body.email, body.otp);
    const res = ok({ user: result.user }, 'Verification successful');
    res.cookies.set(AUTH_COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365 * 10,
    });
    return res;
  }
);
