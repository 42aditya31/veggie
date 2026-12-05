import { type ReactElement } from 'react';

import styles from './Spinner.module.css';

/** `vpSpin` 700 ms ring (03 C.3). Decorative: pair it with text or aria-busy. */
export function Spinner({ size = 20 }: { size?: 16 | 20 }): ReactElement {
  return (
    <span className={styles.spinner} style={{ width: size, height: size }} aria-hidden="true" />
  );
}
