import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { LoginPage } from './LoginPage';

const login = vi.fn();
let mockStatus = 'unauthenticated';
const mockUser: unknown = null;

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({
    status: mockStatus,
    user: mockUser,
    login,
    register: vi.fn(),
    logout: vi.fn(),
  }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );

describe('LoginPage', () => {
  beforeEach(() => {
    login.mockReset();
    mockStatus = 'unauthenticated';
  });

  it('shows a validation error for a bad email and does not call login', async () => {
    renderPage();
    await userEvent.type(screen.getByTestId('login-email'), 'not-an-email');
    await userEvent.type(screen.getByTestId('login-password'), 'secret');
    await userEvent.click(screen.getByTestId('login-submit'));
    expect(screen.getByTestId('login-email-error')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('shows a form-level error when login returns INVALID_CREDENTIALS', async () => {
    login.mockResolvedValue({ ok: false, code: 'INVALID_CREDENTIALS' });
    renderPage();
    await userEvent.type(screen.getByTestId('login-email'), 'o@demo.test');
    await userEvent.type(screen.getByTestId('login-password'), 'wrong');
    await userEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() =>
      expect(screen.getByTestId('login-error')).toHaveTextContent('Invalid email or password.'),
    );
  });

  it('calls login with the entered credentials when valid', async () => {
    login.mockResolvedValue({ ok: true });
    renderPage();
    await userEvent.type(screen.getByTestId('login-email'), 'o@demo.test');
    await userEvent.type(screen.getByTestId('login-password'), 'Passw0rd!');
    await userEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() => expect(login).toHaveBeenCalledWith('o@demo.test', 'Passw0rd!'));
  });
});
