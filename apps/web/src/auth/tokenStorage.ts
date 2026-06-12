const REFRESH_TOKEN_KEY = 'cr_refresh_token';

export const getRefreshToken = (): string | null => localStorage.getItem(REFRESH_TOKEN_KEY);

export const setRefreshToken = (token: string): void =>
  localStorage.setItem(REFRESH_TOKEN_KEY, token);

export const clearRefreshToken = (): void => localStorage.removeItem(REFRESH_TOKEN_KEY);
