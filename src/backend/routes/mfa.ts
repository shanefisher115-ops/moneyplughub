/**
 * Authenticator-app MFA management. Mounted at /api/auth/mfa.
 *
 *   GET  /status          -> { enabled, recovery_codes_remaining, session_verified }
 *   POST /setup           -> { secret, otpauth_url }   (starts setup; nothing enabled yet)
 *   POST /enable {code}   -> { recovery_codes, token } (confirms setup; returns an MFA-verified session)
 *   POST /step-up {code}  -> { token }                 (re-verify; needed before bank linking)
 *   POST /recovery-codes {code} -> { recovery_codes }  (replaces all codes)
 *   POST /disable {code}  -> {}                        (requires a valid code)
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { recordAuditLog } from '../db';
import { config } from '../config';
import { otpauthUrl } from '../security/totp';
import {
  beginSetup,
  confirmSetup,
  disableMfa,
  getMfaStatus,
  isMfaEnabled,
  regenerateRecoveryCodes,
  verifySecondFactor,
} from '../security/mfaStore';
import { issueSessionToken, setSessionCookie } from '../security/session';
import { rateLimit } from '../security/rateLimit';

const router = Router();
const codeSchema = z.object({ code: z.string().min(6).max(32) });

const perUserLimiter = rateLimit({
  name: 'mfa-manage',
  windowMs: 15 * 60_000,
  max: 30,
  key: (req) => (req as AuthenticatedRequest).user?.id || req.ip || 'anon',
});

router.use(authenticateToken, perUserLimiter);

router.get('/status', (req: AuthenticatedRequest, res: Response) => {
  const status = getMfaStatus(req.user!.id);
  res.json({ success: true, data: { ...status, session_verified: !!req.auth?.mfa } });
});

router.post('/setup', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  if (isMfaEnabled(user.id)) {
    res.status(409).json({ success: false, error: 'Two-factor authentication is already on. Turn it off first to re-enroll.' });
    return;
  }
  const secret = beginSetup(user.id);
  recordAuditLog(user.id, 'MFA_SETUP_STARTED', 'user_mfa', user.id, null);
  res.json({
    success: true,
    data: {
      secret,
      otpauth_url: otpauthUrl(secret, user.email, config.mfa.issuer),
      issuer: config.mfa.issuer,
      account: user.email,
    },
  });
});

router.post('/enable', (req: AuthenticatedRequest, res: Response) => {
  const parsed = codeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Enter the 6-digit code from your authenticator app.' });
    return;
  }
  const user = req.user!;
  const result = confirmSetup(user.id, parsed.data.code);
  if (!result.ok) {
    res.status(400).json({ success: false, error: result.error });
    return;
  }
  // They just proved possession of the authenticator, so upgrade this session.
  const token = issueSessionToken(user, { mfa: true, amr: ['pwd', 'otp'] });
  setSessionCookie(res, token);
  recordAuditLog(user.id, 'MFA_ENABLED', 'user_mfa', user.id, { method: 'totp' });
  res.json({ success: true, data: { recovery_codes: result.recoveryCodes, token } });
});

router.post('/step-up', (req: AuthenticatedRequest, res: Response) => {
  const parsed = codeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Enter your 6-digit code.' });
    return;
  }
  const user = req.user!;
  if (!isMfaEnabled(user.id)) {
    res.status(409).json({ success: false, code: 'mfa_not_enrolled', error: 'Turn on two-factor authentication first.' });
    return;
  }
  const result = verifySecondFactor(user.id, parsed.data.code);
  if (!result.ok) {
    recordAuditLog(user.id, 'MFA_STEP_UP_FAILED', 'user_mfa', user.id, { locked_until: result.locked_until ?? null });
    res.status(result.locked_until ? 429 : 401).json({ success: false, error: result.error });
    return;
  }
  const token = issueSessionToken(user, { mfa: true, amr: ['pwd', result.method === 'totp' ? 'otp' : 'recovery'] });
  setSessionCookie(res, token);
  recordAuditLog(user.id, 'MFA_STEP_UP', 'user_mfa', user.id, { method: result.method });
  res.json({ success: true, data: { token } });
});

router.post('/recovery-codes', (req: AuthenticatedRequest, res: Response) => {
  const parsed = codeSchema.safeParse(req.body);
  const user = req.user!;
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Enter your current 6-digit code.' });
    return;
  }
  const result = verifySecondFactor(user.id, parsed.data.code);
  if (!result.ok) {
    res.status(result.locked_until ? 429 : 401).json({ success: false, error: result.error });
    return;
  }
  const codes = regenerateRecoveryCodes(user.id);
  recordAuditLog(user.id, 'MFA_RECOVERY_CODES_REGENERATED', 'user_mfa', user.id, null);
  res.json({ success: true, data: { recovery_codes: codes } });
});

router.post('/disable', (req: AuthenticatedRequest, res: Response) => {
  const parsed = codeSchema.safeParse(req.body);
  const user = req.user!;
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Enter your current 6-digit code to turn off two-factor.' });
    return;
  }
  const result = verifySecondFactor(user.id, parsed.data.code);
  if (!result.ok) {
    res.status(result.locked_until ? 429 : 401).json({ success: false, error: result.error });
    return;
  }
  disableMfa(user.id);
  const token = issueSessionToken(user, { mfa: false, amr: ['pwd'] });
  setSessionCookie(res, token);
  recordAuditLog(user.id, 'MFA_DISABLED', 'user_mfa', user.id, null);
  res.json({ success: true, data: { token } });
});

export default router;
