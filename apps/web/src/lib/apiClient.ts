import type { ApiError, ErrorCode } from '@car-rental/shared-types';
import { config } from '../config';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from '../auth/tokenStorage';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'UNKNOWN';
export type ApiResult<T> = { data: T } | { error: { code: ClientErrorCode; message: string } };

let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};
export const getAccessToken = (): string | null => accessToken;
export const setOnSessionExpired = (cb: (() => void) | null): void => {
  onSessionExpired = cb;
};

type Method = 'GET' | 'POST';

const rawFetch = (
  method: Method,
  path: string,
  body: unknown,
  auth: boolean,
): Promise<Response> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(`${config.apiBaseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
};

const endSession = (): void => {
  accessToken = null;
  clearRefreshToken();
  onSessionExpired?.();
};

const tryRefresh = async (): Promise<boolean> => {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    endSession();
    return false;
  }
  let res: Response;
  try {
    res = await rawFetch('POST', '/auth/refresh', { refreshToken }, false);
  } catch {
    return false;
  }
  if (!res.ok) {
    endSession();
    return false;
  }
  const json = (await res.json()) as { data: { accessToken: string; refreshToken: string } };
  accessToken = json.data.accessToken;
  setRefreshToken(json.data.refreshToken);
  return true;
};

const parse = async <T>(res: Response): Promise<ApiResult<T>> => {
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    json = undefined;
  }
  if (res.ok && json && typeof json === 'object' && 'data' in json) {
    return { data: (json as { data: T }).data };
  }
  if (json && typeof json === 'object' && 'error' in json) {
    const err = (json as ApiError).error;
    return { error: { code: err.code, message: err.message } };
  }
  return { error: { code: 'UNKNOWN', message: 'Unexpected response' } };
};

const send = async <T>(
  method: Method,
  path: string,
  body: unknown,
  auth: boolean,
  allowRefresh: boolean,
): Promise<ApiResult<T>> => {
  let res: Response;
  try {
    res = await rawFetch(method, path, body, auth);
  } catch {
    return { error: { code: 'NETWORK_ERROR', message: 'Network error' } };
  }
  if (res.status === 401 && auth && allowRefresh) {
    const refreshed = await tryRefresh();
    if (refreshed) return send<T>(method, path, body, true, false);
    return { error: { code: 'INVALID_TOKEN' as ErrorCode, message: 'Session expired' } };
  }
  return parse<T>(res);
};

export const apiClient = {
  get: <T>(path: string, opts?: { auth?: boolean }): Promise<ApiResult<T>> =>
    send<T>('GET', path, undefined, opts?.auth ?? false, true),
  post: <T>(path: string, body: unknown, opts?: { auth?: boolean }): Promise<ApiResult<T>> =>
    send<T>('POST', path, body, opts?.auth ?? false, true),
};
