import { LoginRequest, OwnerRecoveryRequest } from '@vp/admin-contracts';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

/**
 * Auth endpoints #1–#3 for `dev:mock` and tests (13 §9). PIN 123456 signs in as the owner fixture;
 * any other PIN is a wrong PIN. The session lives in memory until sign-out or reload.
 */
let signedIn = false;

/** Tests call this between cases so one test's sign-in never leaks into the next. */
export function resetAuthMock(): void {
  signedIn = false;
}

const BASE = '/api/admin/v1/auth';

export const authHandlers = [
  http.post(`${BASE}/login`, async ({ request }) => {
    const parsed = LoginRequest.safeParse(await request.json());
    if (!parsed.success) return HttpResponse.json(authFixtures.validationFailed, { status: 400 });
    if (parsed.data.pin !== '123456')
      return HttpResponse.json(authFixtures.invalidCredentials, { status: 401 });
    signedIn = true;
    return HttpResponse.json(authFixtures.ownerMe);
  }),
  http.get(`${BASE}/me`, () =>
    signedIn
      ? HttpResponse.json(authFixtures.ownerMe)
      : HttpResponse.json(
          {
            error: {
              code: 'UNAUTHENTICATED',
              message: 'Sign in again.',
              requestId: 'mock-request',
            },
          },
          { status: 401 },
        ),
  ),
  http.post(`${BASE}/logout`, () => {
    signedIn = false;
    return new HttpResponse(null, { status: 204 });
  }),
  // #100 (spec 17 §2): the fixture's key resets the PIN; any other key is a wrong key.
  http.post(`${BASE}/owner-recovery`, async ({ request }) => {
    const parsed = OwnerRecoveryRequest.safeParse(await request.json());
    if (!parsed.success) return HttpResponse.json(authFixtures.validationFailed, { status: 400 });
    if (parsed.data.setupKey !== authFixtures.ownerRecoveryRequest.setupKey)
      return HttpResponse.json(authFixtures.ownerRecoveryWrongKey, { status: 400 });
    return new HttpResponse(null, { status: 204 });
  }),
];
