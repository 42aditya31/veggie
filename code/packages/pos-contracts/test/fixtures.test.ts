import type { EndpointContract } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  BillDetail,
  BillListQuery,
  BillListResponse,
  CreateBillEditRequest,
  CreateSaleRequest,
  PairDeviceRequest,
  posContracts,
  SignInRequest,
} from '../src';
import {
  billsFixtures,
  catalogFixtures,
  customersFixtures,
  deviceFixtures,
  editsFixtures,
  metaFixtures,
  salesFixtures,
  sessionFixtures,
} from '../src/fixtures';

/** Every fixture of an endpoint against its schemas, by registry name (13 §9). */
const EXAMPLES: Record<
  keyof typeof posContracts,
  { request?: unknown; responses: [number, unknown][] }
> = {
  pairDevice: {
    request: deviceFixtures.pairRequest,
    responses: [[201, deviceFixtures.pairResponse]],
  },
  getDevice: { responses: [[200, deviceFixtures.config]] },
  heartbeat: {
    request: deviceFixtures.heartbeatRequest,
    responses: [
      [200, deviceFixtures.heartbeatActive],
      [200, deviceFixtures.heartbeatEnded],
    ],
  },
  getSessionOptions: { responses: [[200, sessionFixtures.options]] },
  signIn: {
    request: sessionFixtures.signInRequest,
    responses: [[201, sessionFixtures.signInResponse]],
  },
  getSession: { responses: [[200, sessionFixtures.current]] },
  getSessionSummary: { responses: [[200, sessionFixtures.summary]] },
  signOut: { responses: [[204, undefined]] },
  getCatalog: {
    responses: [
      [200, catalogFixtures.catalog],
      [304, undefined],
    ],
  },
  lookupCustomers: { responses: [[200, customersFixtures.lookup]] },
  createSale: {
    request: salesFixtures.createRequest,
    responses: [
      [201, salesFixtures.created],
      [200, salesFixtures.replayed],
    ],
  },
  listBills: { responses: [[200, billsFixtures.list]] },
  getBill: {
    responses: [
      [200, billsFixtures.detail],
      [200, billsFixtures.editedDetail],
    ],
  },
  setBillCustomer: {
    request: billsFixtures.setCustomerRequest,
    responses: [[200, billsFixtures.detail]],
  },
  reprintBill: { request: {}, responses: [[201, billsFixtures.reprint]] },
  createBillEdit: {
    request: editsFixtures.refundRequest,
    responses: [
      [201, editsFixtures.refund],
      [200, editsFixtures.refund],
    ],
  },
  eventStream: { responses: [[200, ': ping\n\n']] },
  getMeta: { responses: [[200, metaFixtures.meta]] },
  getSaleByTxn: { responses: [[200, billsFixtures.detail]] },
};

describe('fixtures (13 §9)', () => {
  it('give every endpoint an example of each success status, parsing with its schemas', () => {
    for (const [name, contract] of Object.entries<EndpointContract>(posContracts)) {
      const example = EXAMPLES[name as keyof typeof posContracts];
      const statuses = Object.keys(contract.response).map(Number);
      expect(new Set(example.responses.map(([status]) => status)), name).toEqual(new Set(statuses));
      for (const [status, body] of example.responses) {
        const schema = contract.response[status];
        expect(schema?.safeParse(body).success, `${name} ${String(status)}`).toBe(true);
      }
      if (example.request !== undefined) {
        expect(contract.request?.body?.safeParse(example.request).success, name).toBe(true);
      }
    }
  });
});

describe('request rules', () => {
  it('normalises a typed pairing code and refuses one outside the alphabet', () => {
    expect(PairDeviceRequest.parse({ pairingCode: 'k7qm 3xtp' })).toEqual({
      pairingCode: 'K7QM3XTP',
    });
    const bad = PairDeviceRequest.safeParse({ pairingCode: 'K7QM-3XT0' });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe('Enter the 8-character code from the back office.');
  });

  it('keeps sign-in permissive so the server can answer in the confirmed order', () => {
    expect(SignInRequest.safeParse({}).success).toBe(true);
    expect(SignInRequest.safeParse({ pin: '12' }).success).toBe(true);
    expect(SignInRequest.safeParse({ pin: '123456789' }).success).toBe(false);
  });

  it('requires the customer mobile on a sale, with the confirmed message', () => {
    const noMobile = CreateSaleRequest.safeParse({
      ...salesFixtures.createRequest,
      customer: { mobile: '5833344556' },
    });
    expect(noMobile.error?.issues[0]?.message).toBe(
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.',
    );
    expect(
      CreateSaleRequest.safeParse({ ...salesFixtures.createRequest, payment: { mode: 'credit' } })
        .success,
    ).toBe(false);
    expect(CreateSaleRequest.safeParse({ ...salesFixtures.createRequest, extra: 1 }).success).toBe(
      false,
    );
  });

  it('refuses the same line twice in one edit', () => {
    expect(
      CreateBillEditRequest.safeParse({
        ...editsFixtures.refundRequest,
        lines: [
          { lineNo: 1, qtyMilli: 0 },
          { lineNo: 1, qtyMilli: 500 },
        ],
      }).success,
    ).toBe(false);
  });

  it('reads bill-history filters, a repeated status and the date order', () => {
    expect(BillListQuery.parse({})).toEqual({ scope: 'mine', limit: 50 });
    expect(BillListQuery.parse({ status: 'voided', limit: '10' })).toEqual({
      scope: 'mine',
      status: ['voided'],
      limit: 10,
    });
    expect(BillListQuery.safeParse({ from: '2026-11-29', to: '2026-11-28' }).success).toBe(false);
    expect(BillListQuery.safeParse({ sort: 'total' }).success).toBe(false);
  });

  it('keeps bill amounts as whole paise', () => {
    expect(BillDetail.safeParse({ ...billsFixtures.detail, totalPaise: 250.5 }).success).toBe(
      false,
    );
    expect(BillListResponse.safeParse(billsFixtures.list).success).toBe(true);
  });
});
