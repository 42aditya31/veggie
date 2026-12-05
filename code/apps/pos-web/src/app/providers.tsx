import * as Sentry from '@sentry/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { RuntimeContext, type Runtime } from '@/features/shell';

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

/** Query client, app runtime and the top-level error boundary reporting to GlitchTip (05 §B.9). */
export function Providers({
  client,
  runtime,
  children,
}: {
  client: QueryClient;
  runtime: Runtime;
  children: ReactNode;
}) {
  return (
    <Sentry.ErrorBoundary fallback={<Crashed />}>
      <QueryClientProvider client={client}>
        <RuntimeContext value={runtime}>{children}</RuntimeContext>
      </QueryClientProvider>
    </Sentry.ErrorBoundary>
  );
}
