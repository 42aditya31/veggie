import * as Sentry from '@sentry/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import styles from './App.module.css';

function Crashed() {
  return (
    <main className={styles.screen} role="alert">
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

/** QueryClientProvider plus the top-level error boundary that reports to GlitchTip (05 §B.1). */
export function Providers({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <Sentry.ErrorBoundary fallback={<Crashed />}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </Sentry.ErrorBoundary>
  );
}
