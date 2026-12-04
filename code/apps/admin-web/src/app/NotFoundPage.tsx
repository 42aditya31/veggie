import { type ReactElement } from 'react';
import { Link } from 'react-router';

import styles from './app.module.css';

/** Unknown path inside the shell; the top bar shows "Page not found". */
export function NotFoundPage(): ReactElement {
  return (
    <div className={styles.page}>
      <Link className={styles.link} to="/dashboard">
        Go to the start page
      </Link>
    </div>
  );
}
