import { describe, it, expect } from 'vitest';
import { config } from './config';

describe('config', () => {
  it('exposes apiBaseUrl and providerId strings', () => {
    expect(typeof config.apiBaseUrl).toBe('string');
    expect(typeof config.providerId).toBe('string');
  });

  it('defaults apiBaseUrl to the local auth API when env is unset', () => {
    expect(config.apiBaseUrl).toBe('http://localhost:4000/api/v1');
  });
});
