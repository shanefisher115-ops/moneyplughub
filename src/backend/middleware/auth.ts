import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../db';
import { User } from '../../types';
import type { SessionClaims } from '../security/session';

export interface AuthenticatedRequest extends Request {
  user?: User;
  /** What this session has proven. mfa=true only after a second factor was verified. */
  auth?: { mfa: boolean; mfaAt: number | null; amr: string[] };
}

export function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  // Extract token from Authorization header or cookie
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null)
    || req.cookies?.token;

  if (!token) {
    res.status(401).json({ success: false, error: 'Authentication token missing. Please log in.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as SessionClaims;

    // Special-purpose tokens (e.g. the 5-minute MFA challenge) are never sessions.
    if (decoded.purpose || !decoded.userId) {
      res.status(401).json({ success: false, error: 'Invalid session token.' });
      return;
    }

    const user = db.prepare(`
      SELECT id, email, display_name, role, referral_code, referrer_user_id, referral_count, created_at, updated_at
      FROM users
      WHERE id = ?
    `).get(decoded.userId) as unknown as User | undefined;

    if (!user) {
      res.status(401).json({ success: false, error: 'User account not found or deactivated.' });
      return;
    }

    req.user = user;
    req.auth = {
      mfa: decoded.mfa === true,
      mfaAt: typeof decoded.mfa_at === 'number' ? decoded.mfa_at : null,
      amr: Array.isArray(decoded.amr) ? decoded.amr : ['pwd'],
    };
    next();
  } catch (err) {
    res.status(403).json({ success: false, error: 'Invalid or expired session token.' });
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ success: false, error: 'Access denied: Admin authorization required.' });
    return;
  }
  // Admin consoles touch member financial data, so admins must have verified a second factor.
  if (config.mfa.requireForAdmins && req.auth && !req.auth.mfa) {
    res.status(403).json({ success: false, code: 'mfa_required', error: 'Admin access requires two-factor verification.' });
    return;
  }
  next();
}

/**
 * Require that this session verified a second factor. Optionally require it was recent
 * (step-up), e.g. requireMfa({ maxAgeSeconds: 900 }) before showing Plaid Link.
 * Responds 403 { code: 'mfa_required' } so the client can show the code prompt.
 */
export function requireMfa(opts: { maxAgeSeconds?: number } = {}) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth?.mfa) {
      res.status(403).json({ success: false, code: 'mfa_required', error: 'Two-factor verification required.' });
      return;
    }
    if (opts.maxAgeSeconds && (!auth.mfaAt || Date.now() / 1000 - auth.mfaAt > opts.maxAgeSeconds)) {
      res.status(403).json({ success: false, code: 'mfa_required', error: 'Please re-confirm your two-factor code.' });
      return;
    }
    next();
  };
}
