import { useTranslation } from 'react-i18next';
import styles from './BrandPanel.module.css';

export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <aside className={styles.panel} aria-hidden="true">
      <div className={styles.overlay}>
        <h1 className={styles.title}>{t('app.title')}</h1>
        <p className={styles.tagline}>{t('app.tagline')}</p>
      </div>
    </aside>
  );
}
