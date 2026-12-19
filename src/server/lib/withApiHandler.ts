import { NextRequest, NextResponse } from 'next/server';
import { ZodError, ZodSchema } from 'zod';
import mongoose from 'mongoose';
import { connectDB } from '@/server/config/db';
import { ApiError } from '@/server/utils/ApiError';
import { verifyAuthToken, JwtUserPayload } from '@/server/lib/jwt';
import { sanitizeInput } from '@/server/lib/sanitize';
import { enforceRateLimit } from '@/server/lib/rateLimit';

export const AUTH_COOKIE_NAME = 'cashbook_token';

export interface ApiContext<TBody = unknown> {
  req: NextRequest;
  user: JwtUserPayload | null;
  body: TBody;
  params: Record<string, string>;
}

interface HandlerOptions<TBody> {
  auth?: boolean;
  roles?: string[];
  schema?: ZodSchema<TBody>;
  objectIdParams?: string[];
}

export function withApiHandler<TBody = unknown>(
  options: HandlerOptions<TBody>,
  handler: (ctx: ApiContext<TBody>) => Promise<NextResponse>
) {
  return async (
    req: NextRequest,
    routeContext: { params: Promise<Record<string, string>> }
  ): Promise<NextResponse> => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const ip = req.headers.get('x-forwarded-for') || 'local';
        enforceRateLimit(`write:${ip}`, 120, 60_000);
      }

      await connectDB();

      const params = routeContext?.params ? await routeContext.params : {};

      if (options.objectIdParams) {
        for (const paramKey of options.objectIdParams) {
          const val = params[paramKey];
          if (val && !mongoose.Types.ObjectId.isValid(val)) {
            throw ApiError.badRequest(`Invalid ${paramKey} identifier`);
          }
        }
      }

      let user: JwtUserPayload | null = null;
      const requireAuth = options.auth !== false;

      if (requireAuth) {
        const cookieToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
        const authHeader = req.headers.get('authorization');
        const bearerToken = authHeader?.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : undefined;
        const token = cookieToken || bearerToken;

        if (!token) {
          throw ApiError.unauthorized('Authentication required');
        }

        user = await verifyAuthToken(token);
        if (!user) {
          throw ApiError.unauthorized('Session expired or invalid');
        }

        if (options.roles && options.roles.length > 0 && !options.roles.includes(user.role)) {
          throw ApiError.forbidden('You do not have permission to perform this action');
        }
      }

      let body = undefined as TBody;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const contentType = req.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const raw = await req.json().catch(() => ({}));
          const sanitized = sanitizeInput(raw);
          if (options.schema) {
            body = options.schema.parse(sanitized);
          } else {
            body = sanitized as TBody;
          }
        } else if (options.schema) {
          body = options.schema.parse({});
        }
      }

      return await handler({ req, user, body, params });
    } catch (err) {
      if (err instanceof ApiError) {
        return NextResponse.json(
          { success: false, message: err.message, details: err.details },
          { status: err.statusCode }
        );
      }

      if (err instanceof ZodError) {
        return NextResponse.json(
          {
            success: false,
            message: err.errors[0]?.message || 'Validation failed',
            details: err.errors,
          },
          { status: 400 }
        );
      }

      if (err instanceof mongoose.Error.CastError) {
        return NextResponse.json(
          { success: false, message: 'Invalid resource ID format' },
          { status: 400 }
        );
      }

      if (err instanceof mongoose.Error.ValidationError) {
        return NextResponse.json(
          { success: false, message: err.message },
          { status: 400 }
        );
      }

      console.error('[API Error]', err);
      return NextResponse.json(
        {
          success: false,
          message:
            process.env.NODE_ENV === 'production'
              ? 'Internal server error'
              : (err as Error)?.message || 'Internal server error',
        },
        { status: 500 }
      );
    }
  };
}
