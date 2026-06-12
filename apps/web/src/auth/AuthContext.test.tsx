import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from './AuthContext';
import { useAuth } from './useAuth';
import { setRefreshToken, getRefreshToken } from './tokenStorage';

vi.mock('../lib/apiClient', () => ({
  apiClient: { post: vi.fn(), get: vi.fn() },
  setAccessToken: vi.fn(),
  setOnSessionExpired: vi.fn(),
}));

import { apiClient } from '../lib/apiClient';

const loginData = {
  accessToken: 'a1',
  refreshToken: 'r1',
  user: {
    id: 'u1',
    email: 'o@demo.test',
    firstName: 'Demo',
    lastName: 'Owner',
    userType: 'staff',
    providerId: 'p1',
  },
};

function Harness() {
  const { status, user, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="name">{user ? `${user.firstName} ${user.lastName}` : '-'}</span>
      <button onClick={() => void login('o@demo.test', 'pw')}>login</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

const renderHarness = () =>
  render(
    <AuthProvider>
      <Harness />
    </AuthProvider>,
  );

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(apiClient.post).mockReset();
    vi.mocked(apiClient.get).mockReset();
  });

  it('boots to unauthenticated when no refresh token is stored', async () => {
    renderHarness();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
  });

  it('login stores the refresh token, sets the user, and becomes authenticated', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: loginData });
    renderHarness();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));

    await userEvent.click(screen.getByText('login'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('name')).toHaveTextContent('Demo Owner');
    expect(getRefreshToken()).toBe('r1');
  });

  it('logout clears the token and returns to unauthenticated', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: loginData }); // login
    renderHarness();
    await userEvent.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { ok: true } }); // logout
    await userEvent.click(screen.getByText('logout'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(getRefreshToken()).toBeNull();
  });

  it('boot refresh authenticates when a refresh token exists', async () => {
    setRefreshToken('r0');
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      data: { accessToken: 'a2', refreshToken: 'r2' },
    }); // refresh
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { user: loginData.user } }); // me
    renderHarness();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('name')).toHaveTextContent('Demo Owner');
    expect(getRefreshToken()).toBe('r2');
  });
});
