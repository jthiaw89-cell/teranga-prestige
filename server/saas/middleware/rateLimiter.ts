import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  message?: string;
  skip?: (req: Request) => boolean;
}

const buckets = new Map<string, Bucket>();

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

// Periodically purge expired buckets (only in long-lived Node runtimes)
if (typeof setInterval === 'function' && typeof window === 'undefined') {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }, 60_000);
  if (typeof (timer as { unref?: () => void }).unref === 'function') {
    (timer as { unref: () => void }).unref();
  }
}

export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    maxRequests,
    keyPrefix = 'rl',
    message = 'Trop de requêtes effectuées. Merci de réessayer dans quelques instants.',
    skip,
  } = options;

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (process.env.DISABLE_RATE_LIMIT === 'true' || (skip && skip(req))) {
      next();
      return;
    }

    const now = Date.now();
    const key = `${keyPrefix}:${getClientIp(req)}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: message,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSec,
      });
      return;
    }

    next();
  };
}

export function clearRateLimiterBuckets(): void {
  buckets.clear();
}
