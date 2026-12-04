import { Logo } from '@vp/ui-tokens/logo';
import { type ReactElement } from 'react';

import styles from './Splash.module.css';

/** Shown while the session loads (03 B.12): the monogram plays once; static under reduced motion. */
export function Splash(): ReactElement {
  return (
    <div className={styles.splash} role="status" aria-label="Loading">
      <Logo variant="color" mark="monogram" size={64} play />
    </div>
  );
}
