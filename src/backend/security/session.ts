/**
 * Session + MFA challenge tokens.
 *
 * Session JWT claims: { userId, sub, email, role, typ: 'session', mfa, amr, mfa_at? }
 *   - mfa: true only when this session proved a second factor (login or step-up)
 *   - mfa_at: unix seconds of the last second-factor check (used for "recent MFA" gates)
 * Challenge JWT claims: { userId, purpose: 'mfa_challenge', via } — 5 minutes, never accepted as a session.
 */
import { Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface SessionUser {
  id: string;
  email: string;
  role: string;
}

export interface SessionClaims {
  userId: string;
  sub?: string;
  email?: string;
  role?: string;
  typ?: string;
  purpose?: string;
  mfa?: boolean;
  mfa_at?: number;
  amr?: string[];
  isClerk?: boolean;
}

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CHALLENGE_TTL = '5m';

export function issueSessionToken(
  user: SessionUser,
  opts: { mfa: boolean; amr: string[]; isClerk?: boolean }
): string {
  const claims: SessionClaims = {
    userId: user.id,
    sub: user.id,
    email: user.email,
    role: user.role,
    typ: 'session',
    mfa: opts.mfa,
    amr: opts.amr,
  };
  if (opts.mfa) claims.mfa_at = Math.floor(Date.now() / 1000);
  if (opts.isClerk) claims.isClerk = true;
  return jwt.sign(claims, config.jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie('token', token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE_MS,
  });
}

export function issueMfaChallengeToken(userId: string, via: 'password' | 'clerk'): string {
  return jwt.sign({ userId, purpose: 'mfa_challenge', via }, config.jwtSecret, {
    expiresIn: CHALLENGE_TTL,
    algorithm: 'HS256',
  });
}

export function verifyMfaChallengeToken(token: string): { userId: string; via: 'password' | 'clerk' } | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as any;
    if (decoded?.purpose !== 'mfa_challenge' || typeof decoded.userId !== 'string') return null;
    return { userId: decoded.userId, via: decoded.via === 'clerk' ? 'clerk' : 'password' };
  } catch {
    return null;
  }
}
