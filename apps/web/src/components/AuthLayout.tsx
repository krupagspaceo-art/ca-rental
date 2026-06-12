import type { ReactNode } from 'react';
import { BrandPanel } from './BrandPanel';
import { LanguageToggle } from './LanguageToggle';
import styles from './AuthLayout.module.css';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.split}>
      <BrandPanel />
      <main className={styles.formArea}>
        <div className={styles.toggleRow}>
          <LanguageToggle />
        </div>
        <div className={styles.formInner}>{children}</div>
      </main>
    </div>
  );
}
