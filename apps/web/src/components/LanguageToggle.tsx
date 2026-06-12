import { useTranslation } from 'react-i18next';
import i18n, { applyDirection, LANGUAGE_STORAGE_KEY } from '../i18n';
import styles from './LanguageToggle.module.css';

export function LanguageToggle() {
  const { t } = useTranslation();
  const change = (lng: 'en' | 'ar'): void => {
    void i18n.changeLanguage(lng);
    applyDirection(lng);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
  };
  return (
    <div className={styles.toggle}>
      <button type="button" data-testid="lang-en" onClick={() => change('en')}>
        {t('lang.en')}
      </button>
      <button type="button" data-testid="lang-ar" onClick={() => change('ar')}>
        {t('lang.ar')}
      </button>
    </div>
  );
}
