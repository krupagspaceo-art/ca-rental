import { describe, it, expect } from 'vitest';
import { signAccessToken, verifyAccessToken } from '../../src/lib/jwt.js';
import { generateRefreshToken, hashRefreshToken } from '../../src/lib/refreshToken.js';

describe('jwt', () => {
  it('signs and verifies an access token carrying claims', () => {
    const token = signAccessToken({ sub: 'u1', providerId: 'p1', userType: 'staff' });
    const claims = verifyAccessToken(token);
    expect(claims.sub).toBe('u1');
    expect(claims.providerId).toBe('p1');
    expect(claims.userType).toBe('staff');
  });

  it('throws on a tampered token', () => {
    expect(() => verifyAccessToken('not.a.jwt')).toThrow();
  });
});

describe('refreshToken', () => {
  it('generates a random raw token and a stable hash', () => {
    const raw = generateRefreshToken();
    expect(raw).toHaveLength(64); // 32 bytes hex
    expect(hashRefreshToken(raw)).toBe(hashRefreshToken(raw));
    expect(hashRefreshToken(raw)).not.toBe(raw);
  });
});
