import * as Sentry from '@sentry/react';
import { useEffect } from 'react';
import { useRouteError } from 'react-router';

import styles from './placeholder.module.css';

/** errorElement for every route (03 §B.1): reports to GlitchTip and offers a reload. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className={styles.page} role="alert">
      <h1 className={styles.title}>Something went wrong. Try again.</h1>
      <button
        className={styles.button}
        type="button"
        onClick={() => {
          window.location.reload();
        }}
      >
        Reload
      </button>
    </main>
  );
}
