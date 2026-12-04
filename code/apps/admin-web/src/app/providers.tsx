import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ToastProvider } from '@/shared/ui/Toast';

/** App-wide providers (03 §B.1). The Overlay and SSE providers join here as their features land. */
export function Providers({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      {children}
      <ToastProvider />
    </QueryClientProvider>
  );
}
