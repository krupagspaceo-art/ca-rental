import { createContext, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { config } from '../config';
import { apiClient, setAccessToken, setOnSessionExpired } from '../lib/apiClient';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from './tokenStorage';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  userType: 'staff' | 'customer';
  providerId: string;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
export type AuthResult = { ok: true } | { ok: false; code: string };

interface RegisterInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (input: RegisterInput) => Promise<AuthResult>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const res = await apiClient.post<{ accessToken: string; refreshToken: string; user: User }>(
      '/auth/login',
      { providerId: config.providerId, email, password },
    );
    if ('error' in res) return { ok: false, code: res.error.code };
    setAccessToken(res.data.accessToken);
    setRefreshToken(res.data.refreshToken);
    setUser(res.data.user);
    setStatus('authenticated');
    return { ok: true };
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<AuthResult> => {
      const res = await apiClient.post<{ userId: string }>('/auth/register', {
        providerId: config.providerId,
        role: 'staff',
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        password: input.password,
      });
      if ('error' in res) return { ok: false, code: res.error.code };
      return login(input.email, input.password);
    },
    [login],
  );

  const logout = useCallback(async (): Promise<void> => {
    await apiClient.post('/auth/logout', {}, { auth: true });
    setAccessToken(null);
    clearRefreshToken();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    setOnSessionExpired(() => {
      setUser(null);
      setStatus('unauthenticated');
    });
    return () => setOnSessionExpired(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const boot = async (): Promise<void> => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) {
        if (!cancelled) setStatus('unauthenticated');
        return;
      }
      const refreshed = await apiClient.post<{ accessToken: string; refreshToken: string }>(
        '/auth/refresh',
        { refreshToken },
      );
      if ('error' in refreshed) {
        clearRefreshToken();
        if (!cancelled) setStatus('unauthenticated');
        return;
      }
      setAccessToken(refreshed.data.accessToken);
      setRefreshToken(refreshed.data.refreshToken);
      const me = await apiClient.get<{ user: User }>('/auth/me', { auth: true });
      if ('error' in me) {
        setAccessToken(null);
        clearRefreshToken();
        if (!cancelled) setStatus('unauthenticated');
        return;
      }
      if (!cancelled) {
        setUser(me.data.user);
        setStatus('authenticated');
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, status, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
