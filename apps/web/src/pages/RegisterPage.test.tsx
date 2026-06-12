import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { RegisterPage } from './RegisterPage';

const register = vi.fn();
let mockStatus = 'unauthenticated';

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({ status: mockStatus, user: null, login: vi.fn(), register, logout: vi.fn() }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );

const fill = async () => {
  await userEvent.type(screen.getByTestId('register-firstName'), 'Demo');
  await userEvent.type(screen.getByTestId('register-lastName'), 'Owner');
  await userEvent.type(screen.getByTestId('register-email'), 'new@demo.test');
  await userEvent.type(screen.getByTestId('register-password'), 'Passw0rd!');
};

describe('RegisterPage', () => {
  beforeEach(() => {
    register.mockReset();
    mockStatus = 'unauthenticated';
  });

  it('shows a password-length error and does not call register', async () => {
    renderPage();
    await userEvent.type(screen.getByTestId('register-firstName'), 'Demo');
    await userEvent.type(screen.getByTestId('register-lastName'), 'Owner');
    await userEvent.type(screen.getByTestId('register-email'), 'new@demo.test');
    await userEvent.type(screen.getByTestId('register-password'), 'short');
    await userEvent.click(screen.getByTestId('register-submit'));
    expect(screen.getByTestId('register-password-error')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('shows a form-level error on duplicate email', async () => {
    register.mockResolvedValue({ ok: false, code: 'EMAIL_ALREADY_REGISTERED' });
    renderPage();
    await fill();
    await userEvent.click(screen.getByTestId('register-submit'));
    await waitFor(() =>
      expect(screen.getByTestId('register-error')).toHaveTextContent(
        'That email is already registered.',
      ),
    );
  });

  it('calls register with the form values when valid', async () => {
    register.mockResolvedValue({ ok: true });
    renderPage();
    await fill();
    await userEvent.click(screen.getByTestId('register-submit'));
    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({
        firstName: 'Demo',
        lastName: 'Owner',
        email: 'new@demo.test',
        password: 'Passw0rd!',
      }),
    );
  });
});
