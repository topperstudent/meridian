import type { NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  public check(key: string, windowMs: number, maxRequests: number, now = Date.now()): {
    allowed: boolean;
    retryAfterSeconds: number;
    remaining: number;
  } {
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterMs = Math.max(1000, windowMs - (now - oldest));
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }
    timestamps.push(now);
    this.buckets.set(key, timestamps);

    // Opportunistic sweep when map grows large
    if (this.buckets.size > 2000) {
      for (const [k, list] of this.buckets.entries()) {
        const fresh = list.filter((t) => now - t < windowMs);
        if (fresh.length === 0) this.buckets.delete(k);
        else this.buckets.set(k, fresh);
      }
    }

    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, maxRequests - timestamps.length),
    };
  }
}

export function getRequestClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'local';
}

export function createRateLimitMiddleware(
  limiter: SlidingWindowRateLimiter,
  options: RateLimitOptions
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getRequestClientIp(req);
    const key = `${options.keyPrefix}:${ip}`;
    const verdict = limiter.check(key, options.windowMs, options.maxRequests);
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error:
          options.message ??
          `Too many requests. Please wait ${verdict.retryAfterSeconds}s and try again.`,
      });
      return;
    }
    next();
  };
}
