import crypto from 'node:crypto';
import { getJwtConfig } from '../config/env.ts';

export interface AuthJwtPayload {
  sub: string;
  userId: number;
  email: string;
  name: string | null;
  iat: number;
  exp: number;
}

const SCRYPT_KEYLEN = 64;

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actual = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function signAuthJwt(
  claims: {
    sub: string;
    userId: number;
    email: string;
    name: string | null;
  },
  ttlSecondsOverride?: number
): string {
  const { secret, expiresInSeconds } = getJwtConfig();
  const ttl = ttlSecondsOverride ?? expiresInSeconds;
  const now = Math.floor(Date.now() / 1000);

  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: claims.sub,
      userId: claims.userId,
      email: claims.email,
      name: claims.name,
      iat: now,
      exp: now + ttl,
    } satisfies AuthJwtPayload)
  );

  const signingInput = `${header}.${payload}`;
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(signingInput).digest()
  );
  return `${signingInput}.${signature}`;
}

export function verifyAuthJwt(token: string): AuthJwtPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) {
    throw new Error('Malformed authentication token.');
  }

  let headerJson: { alg?: string; typ?: string };
  try {
    headerJson = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
  } catch {
    throw new Error('Invalid token header.');
  }

  if (headerJson.alg !== 'HS256') {
    throw new Error('Unsupported token signing algorithm.');
  }

  const { secret } = getJwtConfig();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const actualSig = base64UrlDecode(encodedSig);

  if (
    actualSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(actualSig, expectedSig)
  ) {
    throw new Error('Invalid token signature.');
  }

  let payload: AuthJwtPayload;
  try {
    payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8'));
  } catch {
    throw new Error('Invalid token payload.');
  }

  if (
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number'
  ) {
    throw new Error('Token payload is missing required claims.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    throw new Error('Token has expired.');
  }

  return payload;
}

