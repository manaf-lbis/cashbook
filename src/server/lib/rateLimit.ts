import { ApiError } from '@/server/utils/ApiError';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

export function enforceRateLimit(key: string, maxRequests = 15, windowMs = 60_000): void {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    throw ApiError.tooManyRequests('Too many attempts. Please wait a minute and try again.');
  }
}
