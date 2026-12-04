import { createDummyDb } from '@vp/database/testing';
import { captureError } from '@vp/server-core';
import { describe, expect, it, vi } from 'vitest';

import { createOutboxRepository } from '@/shared/repositories/outbox.repository';

import { createTestContainer } from '../../test/helpers/build-test-app';
import { fixedClock } from '../../test/helpers/fixed-clock';
import { captureLogs } from '../../test/helpers/log-capture';
import { createEventHub, createOutboxListener } from './sse';

vi.mock(import('@vp/server-core'), async (original) => ({
  ...(await original()),
  captureError: vi.fn(),
}));

describe('the event hub (04 §F.6)', () => {
  it('warns when a client asks for more than 2 000 missed events', async () => {
    const logs = captureLogs();
    const hub = createEventHub({
      db: createDummyDb(),
      outbox: {
        ...createOutboxRepository(),
        oldestSeq: () => Promise.resolve(1),
        latestSeq: () => Promise.resolve(5_000),
        eventsAfter: () => Promise.resolve([]),
      },
      clock: fixedClock('2026-12-02T06:00:00.000Z'),
      logger: logs.logger,
    });
    const client = {
      userId: 1,
      write: () => true,
      end: () => undefined,
      isValid: () => Promise.resolve(true),
    };

    await hub.connect({ ...client, lastEventId: 3_000 }); // 2 000 missed: fine
    await hub.connect({ ...client, lastEventId: 2_999 }); // 2 001 missed

    expect(logs.entries()).toMatchObject([{ level: 40, msg: 'long event replay', events: 2_001 }]);
    hub.closeAll();
  });
});

describe('the event listener (04 §B.9, §F.6)', () => {
  it('reports a lost connection once, and the failed retries only as warnings', async () => {
    const logs = captureLogs();
    const listener = createOutboxListener({
      databaseUrl: 'postgres://nobody:none@127.0.0.1:1/none',
      hub: createTestContainer().events.hub,
      logger: logs.logger,
    });

    await listener.start();
    await listener.start(); // as its retry timer would
    await listener.stop();

    expect(logs.entries()).toMatchObject([
      { level: 50, msg: 'event listener connection lost; retrying' },
      { level: 40, msg: 'event listener still not connected; retrying' },
    ]);
    expect(captureError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      job: 'event-listener',
    });
  });
});
