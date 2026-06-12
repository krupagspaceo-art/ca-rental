import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/useAuth';
import { AuthLayout } from './AuthLayout';

export function SignedIn() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <AuthLayout>
      <div data-testid="signed-in">
        <p data-testid="signed-in-name">
          {t('signedIn.as', { name: `${user.firstName} ${user.lastName}` })}
        </p>
        <button type="button" data-testid="logout-button" onClick={() => void logout()}>
          {t('signedIn.logout')}
        </button>
      </div>
    </AuthLayout>
  );
}
