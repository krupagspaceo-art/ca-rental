import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/password.js';

describe('password', () => {
  it('hashes then verifies the same password', async () => {
    const hash = await hashPassword('Passw0rd!');
    expect(hash).not.toBe('Passw0rd!');
    expect(await verifyPassword(hash, 'Passw0rd!')).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('Passw0rd!');
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
});
