/**
 * RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30-second steps) with no third-party deps.
 * Compatible with Google Authenticator, Authy, 1Password, Microsoft Authenticator, etc.
 */
import crypto from 'crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 20 random bytes = 160-bit secret, as RFC 4226 recommends. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function hotp(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', secret).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return (bin % 10 ** digits).toString().padStart(digits, '0');
}

export function timeStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
}

/**
 * Checks a code against the current step +/- `window` steps (clock drift).
 * Returns the matched step so callers can block replays, or null.
 */
export function verifyTotp(
  secretB32: string,
  code: string,
  opts: { window?: number; nowMs?: number; afterStep?: number | null } = {}
): number | null {
  const normalized = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalized)) return null;
  const secret = base32Decode(secretB32);
  const current = timeStep(opts.nowMs);
  const window = opts.window ?? 1;
  let matched: number | null = null;
  for (let s = current - window; s <= current + window; s++) {
    const candidate = hotp(secret, s);
    // constant-time compare; keep looping so timing doesn't reveal which step matched
    if (crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(normalized)) && matched === null) {
      matched = s;
    }
  }
  if (matched === null) return null;
  if (opts.afterStep != null && matched <= opts.afterStep) return null; // replay
  return matched;
}

export function otpauthUrl(secretB32: string, accountName: string, issuer = 'MoneyPlugHub'): string {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret: secretB32,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
