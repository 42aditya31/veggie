import { deviceFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';

/** Device #1–#3 from the contract fixtures (13 §9): a paired counter with a live session. */
export const deviceHandlers = [
  http.post('/api/pos/v1/device/pairing', () =>
    HttpResponse.json(deviceFixtures.pairResponse, { status: 201 }),
  ),
  http.get('/api/pos/v1/device', () => HttpResponse.json(deviceFixtures.config)),
  http.post('/api/pos/v1/device/heartbeat', () =>
    HttpResponse.json({ ...deviceFixtures.heartbeatActive, minClientVersion: '0.0.0' }),
  ),
];
