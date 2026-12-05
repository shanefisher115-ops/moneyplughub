import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { db, runInTransaction, recordAuditLog, initializeUserFinancialProfile } from '../db';
import { config } from '../config';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { User, AuthResponse, ApiResponse } from '../../types';
import { attributeReferralConversion } from './referrals';
import { processReferralEvent } from './growth';
import { generateClientFingerprint, getClientIp } from '../middleware/referralAntiFraud';
import { getMfaStatus, isMfaEnabled, verifySecondFactor } from '../security/mfaStore';
import {
  issueMfaChallengeToken,
  issueSessionToken,
  setSessionCookie,
  verifyMfaChallengeToken,
} from '../security/session';
import { rateLimit } from '../security/rateLimit';

const router = Router();

// Brute-force protection (per IP). The second-factor step also has a per-user lockout in the DB.
const loginLimiter = rateLimit({ name: 'login', windowMs: 15 * 60_000, max: 20 });
const mfaLoginLimiter = rateLimit({ name: 'login-mfa', windowMs: 15 * 60_000, max: 15 });

const mfaLoginSchema = z.object({
  mfa_token: z.string().min(10),
  code: z.string().min(6).max(32),
});

/**
 * Finishes sign-in for a verified first factor: if the account has MFA on, return a
 * short-lived challenge instead of a session; otherwise issue the session.
 */
function completeFirstFactor(
  res: Response,
  user: { id: string; email: string; role: string },
  via: 'password' | 'clerk',
  safeUser: unknown
) {
  if (isMfaEnabled(user.id)) {
    recordAuditLog(user.id, 'USER_LOGIN_MFA_CHALLENGE', 'users', user.id, { via });
    res.json({
      success: true,
      data: { mfa_required: true, mfa_token: issueMfaChallengeToken(user.id, via) },
    });
    return;
  }
  const token = issueSessionToken(user, { mfa: false, amr: [via === 'clerk' ? 'ext' : 'pwd'], isClerk: via === 'clerk' });
  setSessionCookie(res, token);
  recordAuditLog(user.id, 'USER_LOGIN', 'users', user.id, { role: user.role, via, mfa: false });
  res.json({ success: true, data: { token, user: safeUser } });
}

// Validation Schemas
const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  display_name: z.string().min(2, 'Display name must be at least 2 characters'),
  referral_code: z.string().optional().nullable(),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

function generateReferralCode(): string {
  // Using 3 bytes gives 6 hex characters. Very fast and high entropy.
  // DB UNIQUE constraint handles practically impossible collisions.
  return 'PLUG-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

/**
 * Public: Validate referral code before registration
 */
router.get('/validate-ref/:code', (req: Request, res: Response) => {
  const code = req.params.code.trim();
  const referrer = db.prepare(`
    SELECT id, display_name, referral_code 
    FROM users 
    WHERE referral_code = ? COLLATE NOCASE
  `).get(code) as unknown as { id: string; display_name: string; referral_code: string } | undefined;

  if (!referrer) {
    res.status(404).json({ success: false, error: 'Referral code not found' });
    return;
  }

  res.json({
    success: true,
    data: {
      referrer_name: referrer.display_name,
      referral_code: referrer.referral_code,
      bonus_amount_usd: config.commissionAmountUsd,
    }
  });
});

/**
 * Register a new user with optional referral code
 */
router.post('/register', (req: Request, res: Response) => {
  const parseResult = registerSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({ 
      success: false, 
      error: parseResult.error.errors.map(e => e.message).join(', ') 
    });
    return;
  }

  const { email, password, display_name, referral_code } = parseResult.data;
  const normalizedEmail = email.trim().toLowerCase();

  // Check if email already registered
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existingUser) {
    res.status(409).json({ success: false, error: 'Email is already registered. Please log in.' });
    return;
  }

  // Find referrer if code was provided
  let referrer: User | undefined;
  if (referral_code && referral_code.trim()) {
    referrer = db.prepare(`
      SELECT id, email, display_name, referral_code, referral_count 
      FROM users 
      WHERE referral_code = ? COLLATE NOCASE
    `).get(referral_code.trim()) as unknown as User | undefined;
  }

  let newUserCode = generateReferralCode();

  const userId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const salt = bcrypt.genSaltSync(10);
  const passwordHash = bcrypt.hashSync(password, salt);
  const now = new Date().toISOString();

  // Evaluate risk & quarantine status prior to transaction
  const ip = getClientIp(req);
  const fingerprint = generateClientFingerprint(req);
  let isQuarantined = false;

  try {
    runInTransaction(() => {
      // 1. Insert User with initial starter XP
      let success = false;
      while (!success) {
        try {
          db.prepare(`
            INSERT INTO users (
              id, email, password_hash, display_name, role, referral_code,
              referrer_user_id, referral_count, xp, level, streak_days, tier_title, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'user', ?, ?, 0, 100, 1, 1, 'Novice Plug', ?, ?)
          `).run(
            userId,
            normalizedEmail,
            passwordHash,
            display_name.trim(),
            newUserCode,
            referrer ? referrer.id : null,
            now,
            now
          );
          success = true;
        } catch (error: any) {
          if (error.message && error.message.includes('UNIQUE constraint failed: users.referral_code')) {
            newUserCode = generateReferralCode();
          } else {
            throw error;
          }
        }
      }

      // 2. If valid referrer exists, record referral and create real commission entry + XP bonus for referrer
      if (referrer) {
        // Run attribution anti-fraud check inside transaction context
        const attrResult = attributeReferralConversion(userId, referrer.id, ip, { fingerprint, email: normalizedEmail });
        isQuarantined = attrResult.quarantined;

        db.prepare(`
          UPDATE users 
          SET referral_count = referral_count + 1, xp = xp + 350, updated_at = ? 
          WHERE id = ?
        `).run(now, referrer.id);

        const commissionId = `comm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const initialStatus = isQuarantined ? 'quarantined' : 'pending';
        db.prepare(`
          INSERT INTO commission_ledger (
            id, referrer_user_id, referred_user_id, amount_cents, 
            currency, status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'USD', ?, ?, ?, ?)
        `).run(
          commissionId,
          referrer.id,
          userId,
          config.commissionAmountCents,
          initialStatus,
          isQuarantined
            ? `Quarantined commission (${attrResult.reason || 'Security review'})`
            : `Commission earned from referral: ${display_name.trim()} (${normalizedEmail})`,
          now,
          now
        );

        recordAuditLog(
          userId,
          'REFERRAL_COMMISSION_CREATED',
          'commission_ledger',
          commissionId,
          {
            referrer_id: referrer.id,
            referred_id: userId,
            amount_cents: config.commissionAmountCents,
            status: initialStatus
          }
        );
      }

      // Initialize rich financial profile (bank accounts, crypto wallets, debts, budget categories, goals)
      initializeUserFinancialProfile(userId, normalizedEmail);

      recordAuditLog(
        userId,
        'USER_SIGNUP',
        'users',
        userId,
        { email: normalizedEmail, referred_by: referrer ? referrer.id : null }
      );
    });

    if (referrer && !isQuarantined) {
      try {
        processReferralEvent(referrer.id);
      } catch (growthErr) {
        console.error('Growth event processing error:', growthErr);
      }
    }

    const token = issueSessionToken({ id: userId, email: normalizedEmail, role: 'user' }, { mfa: false, amr: ['pwd'] });
    setSessionCookie(res, token);

    const user: User = {
      id: userId,
      email: normalizedEmail,
      display_name: display_name.trim(),
      role: 'user',
      referral_code: newUserCode,
      referrer_user_id: referrer ? referrer.id : null,
      referral_count: 0,
      xp: 100,
      level: 1,
      streak_days: 1,
      tier_title: 'Novice Plug',
      created_at: now,
      updated_at: now,
    };

    const responseData: ApiResponse<AuthResponse> = {
      success: true,
      data: { token, user },
      message: referrer
        ? (isQuarantined
            ? `Account created! Referral bonus queued under security quarantine review.`
            : `Account created! Referral bonus of $${config.commissionAmountUsd.toFixed(2)} + 350 XP recorded for ${referrer.display_name}.`)
        : 'Account created with initial starter budget and crypto ledger initialized!'
    };

    res.status(201).json(responseData);
  } catch (err: any) {
    console.error('Registration failed:', err);
    res.status(500).json({ success: false, error: 'Registration failed due to a database error.' });
  }
});

/**
 * Login existing user
 */
router.post('/login', loginLimiter, (req: Request, res: Response) => {
  const parseResult = loginSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({ 
      success: false, 
      error: parseResult.error.errors.map(e => e.message).join(', ') 
    });
    return;
  }

  const { email, password } = parseResult.data;
  const normalizedEmail = email.trim().toLowerCase();

  const user = db.prepare(`
    SELECT id, email, password_hash, display_name, role, referral_code, referrer_user_id, referral_count, xp, level, streak_days, tier_title, created_at, updated_at
    FROM users
    WHERE email = ?
  `).get(normalizedEmail) as unknown as (User & { password_hash: string }) | undefined;

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    res.status(401).json({ success: false, error: 'Invalid email or password.' });
    return;
  }

  const { password_hash, ...safeUser } = user;
  completeFirstFactor(res, user, 'password', safeUser);
});

/**
 * Second login step: exchange the 5-minute challenge + authenticator (or recovery) code for a session.
 */
router.post('/login/mfa', mfaLoginLimiter, (req: Request, res: Response) => {
  const parsed = mfaLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Enter the 6-digit code from your authenticator app.' });
    return;
  }
  const challenge = verifyMfaChallengeToken(parsed.data.mfa_token);
  if (!challenge) {
    res.status(401).json({ success: false, code: 'mfa_challenge_expired', error: 'Sign-in timed out. Please sign in again.' });
    return;
  }

  const user = db.prepare(`
    SELECT id, email, display_name, role, referral_code, referrer_user_id, referral_count, xp, level, streak_days, tier_title, created_at, updated_at
    FROM users WHERE id = ?
  `).get(challenge.userId) as unknown as User | undefined;
  if (!user) {
    res.status(401).json({ success: false, error: 'Account not found.' });
    return;
  }

  const result = verifySecondFactor(user.id, parsed.data.code);
  if (!result.ok) {
    recordAuditLog(user.id, 'USER_LOGIN_MFA_FAILED', 'users', user.id, { locked_until: result.locked_until ?? null });
    res.status(result.locked_until ? 429 : 401).json({ success: false, error: result.error });
    return;
  }

  const amr = [challenge.via === 'clerk' ? 'ext' : 'pwd', result.method === 'totp' ? 'otp' : 'recovery'];
  const token = issueSessionToken(user, { mfa: true, amr, isClerk: challenge.via === 'clerk' });
  setSessionCookie(res, token);
  recordAuditLog(user.id, 'USER_LOGIN', 'users', user.id, { role: user.role, via: challenge.via, mfa: true, method: result.method });
  res.json({
    success: true,
    data: { token, user },
    ...(result.method === 'recovery'
      ? { message: 'Signed in with a recovery code. That code is now used up; consider generating new ones.' }
      : {}),
  });
});

/**
 * Get current session profile with live financial aggregates & XP
 */
router.get('/me', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;

  const stats = db.prepare(`
    SELECT 
      COUNT(*) as total_commissions,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_cents ELSE 0 END), 0) as pending_amount_cents,
      COALESCE(SUM(CASE WHEN status = 'approved' THEN amount_cents ELSE 0 END), 0) as approved_amount_cents,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_cents ELSE 0 END), 0) as paid_amount_cents,
      COALESCE(SUM(amount_cents), 0) as total_earned_cents
    FROM commission_ledger
    WHERE referrer_user_id = ?
  `).get(user.id) as any;

  res.json({
    success: true,
    data: {
      ...user,
      mfa: {
        enabled: getMfaStatus(user.id).enabled,
        session_verified: !!req.auth?.mfa,
      },
      stats: {
        referral_count: user.referral_count,
        pending_amount_cents: Number(stats?.pending_amount_cents || 0),
        approved_amount_cents: Number(stats?.approved_amount_cents || 0),
        paid_amount_cents: Number(stats?.paid_amount_cents || 0),
        total_earned_cents: Number(stats?.total_earned_cents || 0),
      }
    }
  });
});

const PLACEHOLDER_CLERK_SECRET = 'sk_test_moneyplughub_clerk_secret_2026';

type ClerkVerification =
  | { ok: true; clerkUserId: string; email: string; displayName: string | null }
  | { ok: false; status: number; error: string };

/**
 * Verifies a Clerk session JWT (RS256, CLERK_JWT_KEY from the Clerk dashboard → API keys → JWT public key),
 * then reads the user's verified primary email from the Clerk Backend API (CLERK_SECRET_KEY).
 */
async function verifyClerkSession(sessionToken: string): Promise<ClerkVerification> {
  const pem = (config.clerk.jwtKey || '').replace(/\\n/g, '\n').trim();
  const secret = config.clerk.secretKey;
  if (!pem || !secret || secret === PLACEHOLDER_CLERK_SECRET || !secret.startsWith('sk_')) {
    return { ok: false, status: 503, error: 'Clerk sign-in is not configured on this server.' };
  }
  let claims: any;
  try {
    claims = jwt.verify(sessionToken, pem, { algorithms: ['RS256'], clockTolerance: 5 });
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired Clerk session.' };
  }
  if (typeof claims?.sub !== 'string' || !claims.sub) {
    return { ok: false, status: 401, error: 'Invalid Clerk session.' };
  }
  // azp = the origin that requested the token; must be one of ours when present.
  if (claims.azp && !config.cors.allowedOrigins.includes(claims.azp)) {
    return { ok: false, status: 401, error: 'Clerk session was issued for a different site.' };
  }

  try {
    const r = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(claims.sub)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!r.ok) return { ok: false, status: 502, error: 'Could not load Clerk profile.' };
    const u: any = await r.json();
    const primary = (u.email_addresses || []).find((e: any) => e.id === u.primary_email_address_id);
    if (!primary?.email_address || primary.verification?.status !== 'verified') {
      return { ok: false, status: 403, error: 'Verify your email address with Clerk first.' };
    }
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || null;
    return { ok: true, clerkUserId: claims.sub, email: primary.email_address, displayName: name };
  } catch {
    return { ok: false, status: 502, error: 'Could not reach Clerk.' };
  }
}

/**
 * Clerk Authentication Sync Endpoint
 * Syncs Clerk session data with internal SQLite ACID ledger & deterministic Sigils
 */
router.post('/clerk-sync', loginLimiter, async (req: Request, res: Response) => {
  try {
    // Identity comes ONLY from a verified Clerk session token, never from the request body.
    const authHeader = req.headers['authorization'];
    const sessionToken = (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null)
      || (typeof req.body?.session_token === 'string' ? req.body.session_token : null);
    if (!sessionToken) {
      res.status(401).json({ success: false, error: 'Clerk session token required.' });
      return;
    }
    const verified = await verifyClerkSession(sessionToken);
    if (!verified.ok) {
      res.status(verified.status).json({ success: false, error: verified.error });
      return;
    }

    const clerkId = verified.clerkUserId;
    const email = verified.email;
    const displayName: string | undefined = verified.displayName || undefined;
    const referralCode: string | undefined = typeof req.body?.referralCode === 'string' ? req.body.referralCode : undefined;

    const normalizedEmail = email.trim().toLowerCase();
    const now = new Date().toISOString();

    let user = db.prepare(`
      SELECT id, email, display_name, role, referral_code, referrer_user_id, referral_count, xp, level, streak_days, tier_title, created_at, updated_at
      FROM users
      WHERE email = ?
    `).get(normalizedEmail) as any;

    if (!user) {
      // New user from Clerk
      const effectiveId = clerkId ? `usr_clerk_${clerkId.replace(/[^a-zA-Z0-9_]/g, '')}` : `usr_${Date.now()}`;
      
      let referrer: User | undefined;
      const refCode = (referralCode || req.cookies?.mph_ref || '').trim();
      if (refCode) {
        referrer = db.prepare(`
          SELECT id, email, display_name, referral_code, referral_count 
          FROM users 
          WHERE referral_code = ? COLLATE NOCASE
        `).get(refCode) as unknown as User | undefined;
      }

      let newUserCode = generateReferralCode();

      const insertUser = db.prepare(`
        INSERT INTO users (
          id, email, password_hash, display_name, role, referral_code, 
          referrer_user_id, referral_count, xp, level, streak_days, tier_title, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      runInTransaction(() => {
        let success = false;
        while (!success) {
          try {
            insertUser.run(
              effectiveId,
              normalizedEmail,
              'CLERK_MANAGED_AUTH',
              displayName?.trim() || normalizedEmail.split('@')[0],
              'user',
              newUserCode,
              referrer ? referrer.id : null,
              0,
              100, // starter XP
              1,
              1,
              'Novice Plug',
              now,
              now
            );
            success = true;
          } catch (error: any) {
            if (error.message && error.message.includes('UNIQUE constraint failed: users.referral_code')) {
              newUserCode = generateReferralCode();
            } else {
              throw error;
            }
          }
        }

        initializeUserFinancialProfile(effectiveId, normalizedEmail);

        if (referrer) {
          const ip = getClientIp(req);
          const fingerprint = generateClientFingerprint(req);
          const attrRes = attributeReferralConversion(effectiveId, referrer.id, ip, { fingerprint, email: normalizedEmail });
          if (!attrRes.quarantined) {
            try {
              processReferralEvent(referrer.id);
            } catch {}
          }
        }
      });

      recordAuditLog(effectiveId, 'CLERK_USER_REGISTERED', 'users', effectiveId, { clerkId, referrer: referrer?.referral_code });

      user = db.prepare('SELECT * FROM users WHERE id = ?').get(effectiveId) as any;
    }

    const { password_hash: _omit, ...safeUser } = user;
    completeFirstFactor(res, user, 'clerk', safeUser);
  } catch (err: any) {
    console.error('Clerk sync error:', err);
    res.status(500).json({ success: false, error: 'Failed to sync Clerk profile with database' });
  }
});

/**
 * Logout
 */
router.post('/logout', (req: Request, res: Response) => {
  res.clearCookie('token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

export default router;
