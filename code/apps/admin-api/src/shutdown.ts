import type { Logger } from '@vp/server-core';

import { SHUTDOWN_LIMIT_MS } from './config/constants';

/**
 * Stops the server (04 §G): no new requests, live streams and LISTEN end (`registerSse`), jobs
 * stop, open requests may finish, then the database pool closes. After 10 seconds it stops anyway.
 * Returns the process exit code.
 */
export async function shutDown(d: {
  app: { close(): Promise<void> };
  jobs: { stop(): Promise<void> };
  db: { destroy(): Promise<void> };
  logger: Logger;
}): Promise<0 | 1> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<1>((resolve) => {
    timer = setTimeout(() => {
      d.logger.error('shutdown took too long; stopping now');
      resolve(1);
    }, SHUTDOWN_LIMIT_MS);
  });
  const clean = async (): Promise<0 | 1> => {
    try {
      await Promise.all([d.app.close(), d.jobs.stop()]);
      await d.db.destroy();
      return 0;
    } catch (error) {
      d.logger.error({ err: error }, 'shutdown failed');
      return 1;
    }
  };
  try {
    return await Promise.race([clean(), late]);
  } finally {
    clearTimeout(timer);
  }
}
