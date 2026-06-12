import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { registerSchema } from '../schemas/auth.schemas';
import { Field } from '../components/Field';
import { AuthLayout } from '../components/AuthLayout';
import { SignedIn } from '../components/SignedIn';
import { SocialButtons } from '../components/SocialButtons';
import styles from './RegisterPage.module.css';

export function RegisterPage() {
  const { t } = useTranslation();
  const { status, register } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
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
    const values = { firstName, lastName, email, password };
    const parsed = registerSchema.safeParse(values);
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
    const res = await register(values);
    setSubmitting(false);
    if (!res.ok) setFormError(t(`errors.${res.code}`, { defaultValue: t('errors.UNKNOWN') }));
  };

  return (
    <AuthLayout>
      <div className={styles.header}>
        <p className={styles.brand}>{t('app.title')}</p>
        <h1 className={styles.welcome}>{t('register.welcome')}</h1>
        <p className={styles.subtitle}>{t('register.subtitle')}</p>
      </div>
      <form onSubmit={onSubmit} noValidate>
        <Field
          id="register-firstName"
          testId="register-firstName"
          label={t('register.firstName')}
          placeholder={t('register.firstNamePlaceholder')}
          autoComplete="given-name"
          value={firstName}
          onChange={setFirstName}
          error={fieldErrors.firstName}
        />
        <Field
          id="register-lastName"
          testId="register-lastName"
          label={t('register.lastName')}
          placeholder={t('register.lastNamePlaceholder')}
          autoComplete="family-name"
          value={lastName}
          onChange={setLastName}
          error={fieldErrors.lastName}
        />
        <Field
          id="register-email"
          testId="register-email"
          type="email"
          autoComplete="email"
          label={t('register.email')}
          placeholder={t('register.emailPlaceholder')}
          value={email}
          onChange={setEmail}
          error={fieldErrors.email}
        />
        <Field
          id="register-password"
          testId="register-password"
          type="password"
          autoComplete="new-password"
          label={t('register.password')}
          placeholder={t('register.passwordPlaceholder')}
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
        />
        {formError ? (
          <p className={styles.formError} data-testid="register-error" role="alert">
            {formError}
          </p>
        ) : null}
        <button
          type="submit"
          data-testid="register-submit"
          disabled={submitting}
          className={styles.submit}
        >
          {t('register.submit')}
        </button>
      </form>
      <SocialButtons />
      <p className={styles.alt}>
        {t('register.haveAccount')}{' '}
        <Link to="/login" data-testid="link-to-login">
          {t('register.loginLink')}
        </Link>
      </p>
    </AuthLayout>
  );
}
