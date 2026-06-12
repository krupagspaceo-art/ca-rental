import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './SocialButtons.module.css';

export function SocialButtons() {
  const { t } = useTranslation();
  const [showNote, setShowNote] = useState(false);

  return (
    <div className={styles.wrap}>
      <div className={styles.divider}>
        <span className={styles.dividerText}>{t('social.orWith')}</span>
      </div>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.btn}
          data-testid="social-google"
          aria-label={t('social.google')}
          onClick={() => setShowNote(true)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
            />
          </svg>
        </button>
        <button
          type="button"
          className={styles.btn}
          data-testid="social-apple"
          aria-label={t('social.apple')}
          onClick={() => setShowNote(true)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="#000" aria-hidden="true">
            <path d="M16.37 1.43c0 1.14-.42 2.21-1.13 3.02-.78.89-2.06 1.58-3.14 1.49-.13-1.09.42-2.26 1.1-3.01.76-.86 2.13-1.5 3.17-1.5zM20.5 17.06c-.55 1.26-.81 1.82-1.52 2.93-.99 1.55-2.39 3.48-4.12 3.49-1.54.02-1.94-1.01-4.03-1-2.09.01-2.53 1.02-4.07 1-1.73-.01-3.05-1.75-4.04-3.3-2.77-4.37-3.06-9.5-1.35-12.23 1.21-1.94 3.12-3.08 4.92-3.08 1.83 0 2.98 1.01 4.49 1.01 1.47 0 2.36-1.01 4.48-1.01 1.6 0 3.3.87 4.51 2.38-3.96 2.17-3.31 7.82.25 9.81z" />
          </svg>
        </button>
      </div>
      {showNote ? (
        <p className={styles.note} data-testid="social-note" role="status">
          {t('social.comingSoon')}
        </p>
      ) : null}
    </div>
  );
}
