/**
 * Small in-memory fixed-window rate limiter (no dependencies).
 * Good for a single server instance; per-user MFA lockout in the database
 * covers the multi-instance case for second-factor guessing.
 */
import { Request, Response, NextFunction } from 'express';

interface Bucket { count: number; resetAt: number }

export function rateLimit(opts: {
  name: string;
  windowMs: number;
  max: number;
  key?: (req: Request) => string;
}) {
  const buckets = new Map<string, Bucket>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }, opts.windowMs);
  if (sweep.unref) sweep.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    // Use the right-most X-Forwarded-For entry: it is the one added by our own hosting proxy,
    // so clients can't dodge the limit by sending a fake header.
    const xff = (req.headers['x-forwarded-for'] as string | undefined)?.split(',').map((p) => p.trim()).filter(Boolean);
    const ip = (xff && xff.length ? xff[xff.length - 1] : '') || req.ip || 'unknown';
    const key = `${opts.name}:${opts.key ? opts.key(req) : ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > opts.max) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000).toString());
      res.status(429).json({ success: false, error: 'Too many attempts. Please wait and try again.' });
      return;
    }
    next();
  };
}
