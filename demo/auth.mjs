import { createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_SECRET = process.env.DEMO_AUTH_KEY || 'utf-synthetic-loopback-only-key';

function b64urlEncode(input) {
  return Buffer.from(typeof input === 'string' ? input : JSON.stringify(input))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function b64urlDecode(segment) {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (segment.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function sign(signingInput, secret) {
  return createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Issues a synthetic HS256 JWT for local loopback RBAC testing only.
 * Never use this helper or default key for production authentication.
 */
export function issueSyntheticToken(
  { sub = 'synthetic-user', role, scopes, exp = Math.floor(Date.now() / 1000) + 3600 },
  secret = DEFAULT_SECRET,
) {
  if (typeof role !== 'string' || !role.trim() || !Array.isArray(scopes) || !Number.isInteger(exp)) {
    throw new Error('Invalid synthetic token payload');
  }
  const header = b64urlEncode({ alg: 'HS256', typ: 'JWT' });
  const payload = b64urlEncode({ sub, role, scopes, exp });
  const signature = sign(`${header}.${payload}`, secret);
  return `${header}.${payload}.${signature}`;
}

/** Verifies a synthetic HS256 JWT using constant-time signature comparison and strict expiry checks. */
export function verifySyntheticToken(token, { nowSec = Math.floor(Date.now() / 1000), secret = DEFAULT_SECRET } = {}) {
  if (typeof token !== 'string') return { ok: false, reason: 'missing-token' };
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) return { ok: false, reason: 'malformed-token' };

  const [headerSeg, payloadSeg, sigSeg] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(b64urlDecode(headerSeg));
    payload = JSON.parse(b64urlDecode(payloadSeg));
  } catch {
    return { ok: false, reason: 'invalid-json' };
  }

  if (header?.alg !== 'HS256' || header?.typ !== 'JWT') {
    return { ok: false, reason: 'unsupported-alg' };
  }

  const expectedSig = Buffer.from(sign(`${headerSeg}.${payloadSeg}`, secret));
  const actualSig = Buffer.from(sigSeg);
  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    return { ok: false, reason: 'invalid-signature' };
  }

  if (
    typeof payload?.sub !== 'string' ||
    typeof payload?.role !== 'string' ||
    !Array.isArray(payload?.scopes) ||
    !Number.isInteger(payload?.exp)
  ) {
    return { ok: false, reason: 'invalid-claims' };
  }

  if (payload.exp <= nowSec) {
    return { ok: false, reason: 'token-expired' };
  }

  return { ok: true, claims: payload };
}
