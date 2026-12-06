import { sessionFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';

/** Session #4–#8 from the contract fixtures (13 §9). */
export const sessionHandlers = [
  http.get('/api/pos/v1/session/options', () => HttpResponse.json(sessionFixtures.options)),
  http.post('/api/pos/v1/session', () =>
    HttpResponse.json(sessionFixtures.signInResponse, { status: 201 }),
  ),
  http.get('/api/pos/v1/session', () => HttpResponse.json(sessionFixtures.current)),
  http.get('/api/pos/v1/session/summary', () => HttpResponse.json(sessionFixtures.summary)),
  http.delete('/api/pos/v1/session', () => new HttpResponse(null, { status: 204 })),
];
