import type { NextFunction, Request, Response } from 'express';
import { createRequestId, logger } from '../lib/logger.ts';
import type { AuthRequest } from './auth.ts';

export interface RequestWithId extends Request {
  requestId?: string;
}

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()'
  );
  next();
}

export function requestLoggerMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction
): void {
  const requestId =
    typeof req.headers['x-request-id'] === 'string' &&
    req.headers['x-request-id'].trim().length <= 64
      ? req.headers['x-request-id'].trim()
      : createRequestId();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const status = res.statusCode;
    const meta = {
      requestId,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status,
      durationMs,
    };
    if (status >= 500) {
      logger.error('API request failed', meta);
    } else if (status >= 400) {
      logger.warn('API request returned client error', meta);
    } else {
      logger.info('API request completed', meta);
    }
  });

  next();
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  keyByUser?: boolean;
  message?: string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }, Math.max(30_000, options.windowMs));
  cleanup.unref();

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    const identity =
      options.keyByUser && req.dbUser?.id
        ? `user:${req.dbUser.id}`
        : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const key = `${options.keyPrefix}:${identity}`;

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error:
          options.message ||
          'Too many requests. Please wait a moment and try again.',
      });
    }

    existing.count += 1;
    return next();
  };
}
