// 04 §B.10, §E.11 and Definition of Done 10: a PIN, a pairing code, a cookie or a full mobile
// number never reaches the logs, whichever endpoint makes or takes it.
import {
  AddEmployeeResponse,
  CreateCashierResponse,
  EnableCashierResponse,
  CreateManagerResponse,
  PairingCodeResponse,
  ResetCashierPinResponse,
  ResetManagerPinResponse,
} from '@vp/admin-contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Endpoints, openEndpoints, REQUESTS } from '../helpers/endpoints';
import { captureLogs } from '../helpers/log-capture';

const logs = captureLogs();
let endpoints: Endpoints;

beforeAll(async () => {
  endpoints = await openEndpoints({ logger: logs.logger });
});

afterAll(async () => {
  await endpoints.close();
});

/** What was logged, request ids aside: they are random and may hold any digits. */
const logged = () =>
  logs
    .entries()
    .map(({ reqId: _reqId, ...entry }) => JSON.stringify(entry))
    .join('\n');

describe('secrets never reach the logs', () => {
  it('the PINs and codes the endpoints hand out', async () => {
    const call = async (name: Parameters<Endpoints['call']>[1], body?: object) => {
      const request = REQUESTS[name](endpoints.scenario);
      const res = await endpoints.call('owner', name, body ? { ...request, body } : request);
      return res.json<unknown>();
    };
    const added = REQUESTS.addEmployee(endpoints.scenario).body;
    const secrets = [
      AddEmployeeResponse.parse(await call('addEmployee', { ...added, createPosLogin: true }))
        .posLogin?.pin,
      ResetCashierPinResponse.parse(await call('resetCashierPin')).pin,
      CreateCashierResponse.parse(await call('createCashier')).pin,
      EnableCashierResponse.parse(await call('enableCashier')).pin,
      PairingCodeResponse.parse(await call('createPairingCode')).code,
      CreateManagerResponse.parse(await call('createManagerLogin')).pin,
      ResetManagerPinResponse.parse(await call('resetManagerPin')).pin,
    ];

    expect(logs.entries().length).toBeGreaterThan(secrets.length); // the requests were logged
    for (const secret of secrets) {
      expect(secret).toBeDefined();
      expect(logged()).not.toContain(`"${secret ?? ''}"`);
    }
  });

  it('what people type: PINs, mobile numbers and the session cookie', async () => {
    await endpoints.call('none', 'login');
    await endpoints.call('owner', 'changeOwnerApprovalPin');
    await endpoints.call('owner', 'createCashier', {
      body: { name: 'Typed PIN', pin: '5307', role: 'cashier' },
    });

    for (const secret of [
      '"482913"',
      '"8642"',
      '"5307"',
      endpoints.scenario.owner.mobile,
      'vp_admin_sid=',
    ]) {
      expect(logged()).not.toContain(secret);
    }
  });
});
