import { type ReactElement } from 'react';

import styles from './app.module.css';

/** Empty page body until the page's own feature lands; the shell shows its title (03 B.5). */
export default function PagePlaceholder(): ReactElement {
  return <div className={styles.page} />;
}
