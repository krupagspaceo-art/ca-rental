import { describe, it, expect } from 'vitest';
import { registerSchema, loginSchema } from '../../src/schemas/auth.schemas.js';

describe('auth schemas', () => {
  it('accepts a valid staff registration', () => {
    const r = registerSchema.safeParse({
      providerId: '11111111-1111-1111-1111-111111111111',
      email: 'a@b.com',
      password: 'Passw0rd!',
      role: 'staff',
      firstName: 'A',
      lastName: 'B',
    });
    expect(r.success).toBe(true);
  });

  it('rejects a short password', () => {
    const r = registerSchema.safeParse({
      providerId: '11111111-1111-1111-1111-111111111111',
      email: 'a@b.com',
      password: 'short',
      role: 'staff',
      firstName: 'A',
      lastName: 'B',
    });
    expect(r.success).toBe(false);
  });

  it('rejects login missing email', () => {
    const r = loginSchema.safeParse({ providerId: 'x', password: 'y' });
    expect(r.success).toBe(false);
  });
});
