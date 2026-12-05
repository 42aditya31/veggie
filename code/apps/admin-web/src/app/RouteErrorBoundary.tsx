import * as Sentry from '@sentry/react';
import { type ReactElement, useEffect } from 'react';
import { Link, useLocation, useRouteError } from 'react-router';

import { Button } from '@/shared/ui';

import styles from './app.module.css';

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|ChunkLoadError|Importing a module script failed/i;

const isChunkError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'ChunkLoadError' || CHUNK_ERROR.test(error.message));

const reload = () => {
  window.location.reload();
};

/** errorElement on every route (03 B.11): report to GlitchTip, keep the shell usable. */
export function RouteErrorBoundary(): ReactElement {
  const error = useRouteError();
  const { pathname } = useLocation();
  const newDeploy = isChunkError(error);

  useEffect(() => {
    if (!newDeploy) Sentry.captureException(error, { tags: { route: pathname } });
  }, [error, newDeploy, pathname]);

  return (
    <div className={styles.card} role="alert">
      <p className={styles.cardTitle}>
        {newDeploy ? 'A new version is available.' : 'Something went wrong on this page.'}
      </p>
      <div className={styles.actions}>
        <Button onClick={reload}>Reload</Button>
        {!newDeploy && (
          <Link className={styles.link} to="/dashboard">
            Go to Dashboard
          </Link>
        )}
      </div>
    </div>
  );
}
