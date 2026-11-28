import { Link } from 'react-router';

import styles from './placeholder.module.css';

export function NotFoundPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Page not found</h1>
      <Link className={styles.link} to="/">
        Go to the start page
      </Link>
    </main>
  );
}
