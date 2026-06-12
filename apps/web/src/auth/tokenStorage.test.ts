import { describe, it, expect, beforeEach } from 'vitest';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from './tokenStorage';

describe('tokenStorage', () => {
  beforeEach(() => localStorage.clear());

  it('returns null when nothing is stored', () => {
    expect(getRefreshToken()).toBeNull();
  });

  it('round-trips a token', () => {
    setRefreshToken('abc');
    expect(getRefreshToken()).toBe('abc');
  });

  it('clears the token', () => {
    setRefreshToken('abc');
    clearRefreshToken();
    expect(getRefreshToken()).toBeNull();
  });
});
