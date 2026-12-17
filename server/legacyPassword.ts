import crypto from 'node:crypto';

/** Checks a version 1 password hash ("scrypt$salt$hash"). Delete with the legacy_credentials table, see docs/OPERATIONS.md. */
export function verifyLegacyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hex] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
