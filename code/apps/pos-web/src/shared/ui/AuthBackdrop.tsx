import type { ReactNode } from 'react';

import styles from './AuthBackdrop.module.css';

/** The full-canvas layer behind the pairing and sign-in cards (POS v3 L177), z 40. */
export function AuthBackdrop({ children }: { children: ReactNode }) {
  return <div className={styles.backdrop}>{children}</div>;
}
