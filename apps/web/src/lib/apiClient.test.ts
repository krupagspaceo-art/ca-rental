import { describe, it, expect, beforeEach, vi } from 'vitest';
import { apiClient, setAccessToken, setOnSessionExpired, getAccessToken } from './apiClient';
import { getRefreshToken, setRefreshToken } from '../auth/tokenStorage';

const jsonRes = (status: number, body: unknown): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

describe('apiClient', () => {
  beforeEach(() => {
    localStorage.clear();
    setAccessToken(null);
    setOnSessionExpired(null);
    vi.restoreAllMocks();
  });

  it('returns data on success and sends the bearer token when auth=true', async () => {
    setAccessToken('access-1');
    const fetchMock = vi.fn().mockResolvedValue(jsonRes(200, { data: { user: { id: 'u1' } } }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.get<{ user: { id: string } }>('/auth/me', { auth: true });

    expect(res).toEqual({ data: { user: { id: 'u1' } } });
    const headers = fetchMock.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-1');
  });

  it('maps an error envelope to { error }', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(jsonRes(401, { error: { code: 'INVALID_CREDENTIALS', message: 'no' } })),
    );
    const res = await apiClient.post('/auth/login', { email: 'a', password: 'b' });
    expect(res).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'no' } });
  });

  it('refreshes once on a 401 then retries the original request', async () => {
    setAccessToken('stale');
    setRefreshToken('refresh-1');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonRes(401, { error: { code: 'INVALID_TOKEN', message: 'x' } })) // original
      .mockResolvedValueOnce(
        jsonRes(200, { data: { accessToken: 'fresh', refreshToken: 'refresh-2' } }),
      ) // refresh
      .mockResolvedValueOnce(jsonRes(200, { data: { user: { id: 'u1' } } })); // retry
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.get<{ user: { id: string } }>('/auth/me', { auth: true });

    expect(res).toEqual({ data: { user: { id: 'u1' } } });
    expect(getAccessToken()).toBe('fresh');
    expect(getRefreshToken()).toBe('refresh-2');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('clears the session and calls onSessionExpired when refresh fails', async () => {
    setAccessToken('stale');
    setRefreshToken('refresh-1');
    const onExpired = vi.fn();
    setOnSessionExpired(onExpired);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonRes(401, { error: { code: 'INVALID_TOKEN', message: 'x' } })) // original
      .mockResolvedValueOnce(jsonRes(401, { error: { code: 'INVALID_TOKEN', message: 'x' } })); // refresh fails
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.get('/auth/me', { auth: true });

    expect('error' in res).toBe(true);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it('maps a thrown fetch to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    const res = await apiClient.post('/auth/login', {});
    expect(res).toEqual({ error: { code: 'NETWORK_ERROR', message: expect.any(String) } });
  });
});
