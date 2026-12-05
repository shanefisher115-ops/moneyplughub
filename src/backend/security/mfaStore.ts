/**
 * MFA persistence: encrypted TOTP secrets, hashed one-time recovery codes,
 * replay protection and per-user lockout. Uses the app's node:sqlite database.
 */
import crypto from 'crypto';
import { db, runInTransaction } from '../db';
import { config } from '../config';
import { generateTotpSecret, verifyTotp } from './totp';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const PENDING_SETUP_TTL_MINUTES = 15;
const RECOVERY_CODE_COUNT = 10;

let schemaReady = false;
export function ensureMfaSchema(): void {
  if (schemaReady) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_mfa (
      user_id TEXT PRIMARY KEY,
      secret_enc TEXT,
      pending_secret_enc TEXT,
      pending_created_at TEXT,
      enabled INTEGER NOT NULL DEFAULT 0,
      enabled_at TEXT,
      last_used_step INTEGER,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS user_mfa_recovery_codes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_mfa_recovery_user ON user_mfa_recovery_codes(user_id);
  `);
  schemaReady = true;
}

// ---------- keys ----------

let cachedKey: Buffer | null = null;
function masterKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = config.mfa.encryptionKey.trim();
  if (raw) {
    const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (key.length !== 32) {
      throw new Error('MFA_ENCRYPTION_KEY must be 32 bytes (64 hex chars or base64).');
    }
    cachedKey = key;
  } else if (config.isProd) {
    throw new Error('MFA_ENCRYPTION_KEY is required in production.');
  } else {
    // Development only: derive a stable key so local MFA works without extra setup.
    cachedKey = crypto.createHash('sha256').update('mph-dev-mfa-key:' + config.jwtSecret).digest();
  }
  return cachedKey;
}

function subKey(label: string): Buffer {
  return crypto.createHmac('sha256', masterKey()).update(label).digest();
}

function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', subKey('totp-secret-v1'), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return 'v1:' + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
}

function decrypt(blob: string): string {
  if (!blob.startsWith('v1:')) throw new Error('Unknown MFA secret format');
  const buf = Buffer.from(blob.slice(3), 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', subKey('totp-secret-v1'), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
}

function normalizeRecovery(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function hashRecovery(code: string): string {
  return crypto.createHmac('sha256', subKey('recovery-code-v1')).update(normalizeRecovery(code)).digest('hex');
}

/** Startup check so a misconfigured production deploy fails fast instead of at first login. */
export function assertMfaConfig(): void {
  ensureMfaSchema();
  masterKey();
}

// ---------- reads ----------

interface MfaRow {
  user_id: string;
  secret_enc: string | null;
  pending_secret_enc: string | null;
  pending_created_at: string | null;
  enabled: number;
  enabled_at: string | null;
  last_used_step: number | null;
  failed_attempts: number;
  locked_until: string | null;
}

function getRow(userId: string): MfaRow | undefined {
  ensureMfaSchema();
  return db.prepare('SELECT * FROM user_mfa WHERE user_id = ?').get(userId) as unknown as MfaRow | undefined;
}

export function isMfaEnabled(userId: string): boolean {
  const row = getRow(userId);
  return !!row && row.enabled === 1 && !!row.secret_enc;
}

export function getMfaStatus(userId: string) {
  const row = getRow(userId);
  const remaining = row
    ? (db.prepare('SELECT COUNT(*) AS n FROM user_mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL').get(userId) as any).n
    : 0;
  return {
    enabled: !!row && row.enabled === 1,
    enabled_at: row?.enabled_at ?? null,
    recovery_codes_remaining: Number(remaining || 0),
    locked_until: row?.locked_until && new Date(row.locked_until) > new Date() ? row.locked_until : null,
  };
}

// ---------- setup ----------

export function beginSetup(userId: string): string {
  ensureMfaSchema();
  const secret = generateTotpSecret();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_mfa (user_id, pending_secret_enc, pending_created_at, enabled, failed_attempts, updated_at)
    VALUES (?, ?, ?, 0, 0, ?)
    ON CONFLICT(user_id) DO UPDATE SET pending_secret_enc = excluded.pending_secret_enc,
      pending_created_at = excluded.pending_created_at, updated_at = excluded.updated_at
  `).run(userId, encrypt(secret), now, now);
  return secret;
}

function generateRecoveryCodes(userId: string): string[] {
  const now = new Date().toISOString();
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes
  const codes: string[] = [];
  db.prepare('DELETE FROM user_mfa_recovery_codes WHERE user_id = ?').run(userId);
  const insert = db.prepare(
    'INSERT INTO user_mfa_recovery_codes (id, user_id, code_hash, used_at, created_at) VALUES (?, ?, ?, NULL, ?)'
  );
  for (let i = 0; i < RECOVERY_CODE_COUNT; i++) {
    let raw = '';
    for (let j = 0; j < 10; j++) raw += alphabet[crypto.randomInt(alphabet.length)];
    const code = `${raw.slice(0, 5)}-${raw.slice(5)}`;
    codes.push(code);
    insert.run(`mfarc_${crypto.randomUUID()}`, userId, hashRecovery(code), now);
  }
  return codes;
}

export type ConfirmResult = { ok: true; recoveryCodes: string[] } | { ok: false; error: string };

export function confirmSetup(userId: string, code: string): ConfirmResult {
  const row = getRow(userId);
  if (!row?.pending_secret_enc || !row.pending_created_at) {
    return { ok: false, error: 'No MFA setup in progress. Start setup again.' };
  }
  if (Date.now() - new Date(row.pending_created_at).getTime() > PENDING_SETUP_TTL_MINUTES * 60_000) {
    return { ok: false, error: 'MFA setup expired. Start setup again.' };
  }
  const secret = decrypt(row.pending_secret_enc);
  const step = verifyTotp(secret, code);
  if (step === null) return { ok: false, error: 'That code is not valid. Check your authenticator app and try again.' };

  const now = new Date().toISOString();
  const codes = runInTransaction(() => {
    db.prepare(`
      UPDATE user_mfa SET secret_enc = ?, pending_secret_enc = NULL, pending_created_at = NULL,
        enabled = 1, enabled_at = ?, last_used_step = ?, failed_attempts = 0, locked_until = NULL, updated_at = ?
      WHERE user_id = ?
    `).run(encrypt(secret), now, step, now, userId);
    return generateRecoveryCodes(userId);
  });
  return { ok: true, recoveryCodes: codes };
}

export function disableMfa(userId: string): void {
  ensureMfaSchema();
  runInTransaction(() => {
    db.prepare('DELETE FROM user_mfa_recovery_codes WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_mfa WHERE user_id = ?').run(userId);
  });
}

export function regenerateRecoveryCodes(userId: string): string[] {
  return runInTransaction(() => generateRecoveryCodes(userId));
}

// ---------- verification ----------

export type VerifyResult =
  | { ok: true; method: 'totp' | 'recovery' }
  | { ok: false; error: string; locked_until?: string };

function recordFailure(row: MfaRow): VerifyResult {
  const attempts = row.failed_attempts + 1;
  const now = new Date();
  let lockedUntil: string | null = null;
  if (attempts >= MAX_FAILED_ATTEMPTS) {
    lockedUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60_000).toISOString();
  }
  db.prepare('UPDATE user_mfa SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE user_id = ?').run(
    lockedUntil ? 0 : attempts,
    lockedUntil,
    now.toISOString(),
    row.user_id
  );
  return lockedUntil
    ? { ok: false, error: `Too many incorrect codes. Try again after ${LOCKOUT_MINUTES} minutes.`, locked_until: lockedUntil }
    : { ok: false, error: 'Invalid verification code.' };
}

/** Verifies a 6-digit authenticator code or a one-time recovery code. */
export function verifySecondFactor(userId: string, input: string): VerifyResult {
  const row = getRow(userId);
  if (!row || row.enabled !== 1 || !row.secret_enc) {
    return { ok: false, error: 'Two-factor authentication is not enabled for this account.' };
  }
  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    return { ok: false, error: 'Too many incorrect codes. Try again later.', locked_until: row.locked_until };
  }
  const value = String(input || '').trim();
  const now = new Date().toISOString();

  if (/^\d{3}\s?\d{3}$/.test(value)) {
    const step = verifyTotp(decrypt(row.secret_enc), value, { afterStep: row.last_used_step });
    if (step === null) return recordFailure(row);
    // atomic replay guard: only one request can consume a given step
    const result = db.prepare(`
      UPDATE user_mfa SET last_used_step = ?, failed_attempts = 0, locked_until = NULL, updated_at = ?
      WHERE user_id = ? AND (last_used_step IS NULL OR last_used_step < ?)
    `).run(step, now, userId, step);
    if (Number(result.changes) !== 1) return recordFailure(row);
    return { ok: true, method: 'totp' };
  }

  if (normalizeRecovery(value).length === 10) {
    const used = db.prepare(`
      UPDATE user_mfa_recovery_codes SET used_at = ?
      WHERE user_id = ? AND code_hash = ? AND used_at IS NULL
    `).run(now, userId, hashRecovery(value));
    if (Number(used.changes) === 1) {
      db.prepare('UPDATE user_mfa SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE user_id = ?').run(now, userId);
      return { ok: true, method: 'recovery' };
    }
  }
  return recordFailure(row);
}
