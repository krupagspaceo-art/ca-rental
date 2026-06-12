import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { loginSchema } from '../schemas/auth.schemas';
import { Field } from '../components/Field';
import { AuthLayout } from '../components/AuthLayout';
import { SignedIn } from '../components/SignedIn';
import { SocialButtons } from '../components/SocialButtons';
import styles from './LoginPage.module.css';

export function LoginPage() {
  const { t } = useTranslation();
  const { status, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return <div data-testid="loading" className={styles.loading} />;
  }
  if (status === 'authenticated') {
    return <SignedIn />;
  }

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!errs[key]) errs[key] = t(issue.message);
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (!res.ok) setFormError(t(`errors.${res.code}`, { defaultValue: t('errors.UNKNOWN') }));
  };

  return (
    <AuthLayout>
      <div className={styles.header}>
        <p className={styles.brand}>{t('app.title')}</p>
        <h1 className={styles.welcome}>{t('login.welcome')}</h1>
        <p className={styles.subtitle}>{t('login.subtitle')}</p>
      </div>
      <form onSubmit={onSubmit} noValidate>
        <Field
          id="login-email"
          testId="login-email"
          type="email"
          autoComplete="email"
          label={t('login.email')}
          placeholder={t('login.emailPlaceholder')}
          value={email}
          onChange={setEmail}
          error={fieldErrors.email}
        />
        <Field
          id="login-password"
          testId="login-password"
          type="password"
          autoComplete="current-password"
          label={t('login.password')}
          placeholder={t('login.passwordPlaceholder')}
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
        />
        {formError ? (
          <p className={styles.formError} data-testid="login-error" role="alert">
            {formError}
          </p>
        ) : null}
        <button
          type="submit"
          data-testid="login-submit"
          disabled={submitting}
          className={styles.submit}
        >
          {t('login.submit')}
        </button>
      </form>
      <SocialButtons />
      <p className={styles.alt}>
        {t('login.noAccount')}{' '}
        <Link to="/register" data-testid="link-to-register">
          {t('login.registerLink')}
        </Link>
      </p>
    </AuthLayout>
  );
}
