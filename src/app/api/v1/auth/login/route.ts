import { AuthService } from '@/server/services/AuthService';
import { withApiHandler, AUTH_COOKIE_NAME } from '@/server/lib/withApiHandler';
import { enforceRateLimit } from '@/server/lib/rateLimit';
import { ok } from '@/server/utils/ApiResponse';
import { LoginSchema } from '@/shared/schemas';

export const POST = withApiHandler({ auth: false, schema: LoginSchema }, async ({ req, body }) => {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  enforceRateLimit(`login:${ip}`, 15, 60_000);

  const result = await AuthService.login(body.username, body.password);
  const res = ok({ user: result.user }, 'Login successful');
  res.cookies.set(AUTH_COOKIE_NAME, result.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365 * 10,
  });
  return res;
});
