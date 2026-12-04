// Example requests and responses per endpoint (13 §9), imported as `@vp/pos-contracts/fixtures`
// by the POS Frontend's MSW handlers and by tests. Every fixture parses with its schema
// (test/fixtures.test.ts). Names and amounts follow the v3 design.
import type {
  BillDetail,
  BillListResponse,
  ReprintResponse,
  SetBillCustomerRequest,
} from '../bills';
import type { CatalogResponse } from '../catalog';
import type { CustomerLookupResponse } from '../customers';
import type {
  DeviceConfigResponse,
  HeartbeatRequest,
  HeartbeatResponse,
  PairDeviceRequest,
  PairDeviceResponse,
} from '../device';
import type { BillEditResponse, CreateBillEditRequest } from '../edits';
import type { MetaResponse } from '../meta';
import type { CreateSaleRequest, SaleResponse } from '../sales';
import type {
  SessionOptionsResponse,
  SessionResponse,
  SessionSummaryResponse,
  SignInRequest,
  SignInResponse,
} from '../session';

const terminal = { code: 'POS-01', name: 'Counter 1', location: 'Main counter · entrance' };
const cashier = {
  code: 'CSH-001',
  name: 'Ramesh Yadav',
  shortName: 'Ramesh',
  role: 'cashier',
} as const;
const session = { id: 9412, startedAt: '2026-11-28T01:45:00.000Z' };

const bill = {
  billNo: 'VP-C-2627-000205',
  status: 'completed',
  rev: 1,
  businessDate: '2026-11-28',
  createdAt: '2026-11-28T04:58:00.000Z',
  editedAt: null,
  terminal: { code: 'POS-01', name: 'Counter 1' },
  cashier: { code: 'CSH-001', name: 'Ramesh Yadav', shortName: 'Ramesh' },
  customer: { name: 'Asha Patil', mobile: '9833344556' },
  lines: [
    {
      lineNo: 1,
      productId: 1,
      name: 'Tomato',
      nameHi: 'Tamatar',
      unit: 'kg',
      unitPricePaise: 4_000,
      qtyMilli: 1_500,
      amountPaise: 6_000,
      entryMode: 'scale',
    },
    {
      lineNo: 2,
      productId: 7,
      name: 'Banana',
      nameHi: 'Kela',
      unit: 'dozen',
      unitPricePaise: 6_000,
      qtyMilli: 2_000,
      amountPaise: 12_000,
      entryMode: 'count',
    },
    {
      lineNo: 3,
      productId: 3,
      name: 'Onion',
      nameHi: 'Pyaz',
      unit: 'kg',
      unitPricePaise: 3_500,
      qtyMilli: 2_000,
      amountPaise: 7_000,
      entryMode: 'typed_weight',
    },
  ],
  itemCount: 3,
  subtotalPaise: 25_000,
  roundOffPaise: 0,
  totalPaise: 25_000,
  originalTotalPaise: null,
  payments: {
    net: [{ mode: 'cash', amountPaise: 25_000 }],
    movements: [
      {
        rev: 1,
        direction: 'sale',
        mode: 'cash',
        amountPaise: 25_000,
        businessDate: '2026-11-28',
        createdAt: '2026-11-28T04:58:00.000Z',
      },
    ],
    cashTenderedPaise: 50_000,
    changePaise: 25_000,
  },
  hasCredit: false,
  edits: [],
} satisfies BillDetail;

const editedBill = {
  ...bill,
  status: 'edited',
  rev: 2,
  editedAt: '2026-11-28T10:46:00.000Z',
  lines: bill.lines.slice(1),
  itemCount: 2,
  subtotalPaise: 19_000,
  totalPaise: 19_000,
  originalTotalPaise: 25_000,
  payments: {
    ...bill.payments,
    net: [{ mode: 'cash', amountPaise: 19_000 }],
    movements: [
      ...bill.payments.movements,
      {
        rev: 2,
        direction: 'refund',
        mode: 'cash',
        amountPaise: 6_000,
        businessDate: '2026-11-28',
        createdAt: '2026-11-28T10:46:00.000Z',
      },
    ],
  },
  edits: [
    {
      toRev: 2,
      createdAt: '2026-11-28T10:46:00.000Z',
      editedBy: { code: 'CSH-002', name: 'Pooja Sharma', shortName: 'Pooja' },
      terminal: { code: 'POS-02', name: 'Counter 2' },
      reason: 'Customer changed mind',
      fromTotalPaise: 25_000,
      toTotalPaise: 19_000,
      deltaPaise: -6_000,
      changes: [{ productId: 1, name: 'Tomato', unit: 'kg', changeMilli: -1_500 }],
      settlementMode: 'cash',
      creditNoteNo: 'VP-R-2627-000045',
      approvalReason: 'billed_by_other',
      approvedByName: 'Sunita Rao',
    },
  ],
} satisfies BillDetail;

export const deviceFixtures = {
  pairRequest: { pairingCode: 'K7QM-3XTP' } satisfies PairDeviceRequest,
  pairResponse: {
    terminal: { ...terminal, printerWidthMm: 80 },
  } satisfies PairDeviceResponse,
  config: {
    terminal: { ...terminal, printerWidthMm: 80 },
    shop: {
      name: 'Veggie Point',
      phone: '+91 98200 12345',
      address: 'Shop 4, Green Market Road\nAndheri West, Mumbai 400053',
      upiId: 'veggiepoint@okaxis',
      gstMode: 'none',
      gstin: null,
    },
    device: { id: 17, pairedAt: '2026-11-20T03:30:00.000Z' },
  } satisfies DeviceConfigResponse,
  heartbeatRequest: { appVersion: '2026.12.1' } satisfies HeartbeatRequest,
  heartbeatActive: {
    serverTime: '2026-11-28T05:10:00.000Z',
    minClientVersion: '2026.12.1',
    session: { state: 'active' },
  } satisfies HeartbeatResponse,
  heartbeatEnded: {
    serverTime: '2026-11-28T05:10:00.000Z',
    minClientVersion: '2026.12.1',
    session: {
      state: 'ended',
      reason: 'terminal_locked',
      message: 'Counter locked from the back office',
    },
  } satisfies HeartbeatResponse,
};

export const sessionFixtures = {
  options: {
    pairedTerminalCode: 'POS-01',
    terminals: [
      {
        ...terminal,
        status: 'free',
        inUseBy: null,
        assignedCashierCode: null,
        selectable: true,
      },
      {
        code: 'POS-02',
        name: 'Counter 2',
        location: 'Fruits & dairy side',
        status: 'in_use',
        inUseBy: { cashierCode: 'CSH-002', shortName: 'Pooja' },
        assignedCashierCode: null,
        selectable: false,
      },
      {
        code: 'POS-03',
        name: 'Counter 3',
        location: 'Back counter',
        status: 'locked',
        inUseBy: null,
        assignedCashierCode: null,
        selectable: false,
      },
    ],
    cashiers: [
      { code: 'CSH-002', name: 'Pooja Sharma', shortName: 'Pooja', role: 'cashier' },
      cashier,
      { code: 'CSH-003', name: 'Sunita Rao', shortName: 'Sunita', role: 'manager' },
    ],
  } satisfies SessionOptionsResponse,
  signInRequest: {
    terminalCode: 'POS-01',
    cashierCode: 'CSH-001',
    pin: '1111',
  } satisfies SignInRequest,
  signInResponse: { session, terminal, cashier } satisfies SignInResponse,
  current: {
    session,
    terminal,
    cashier,
    edit: { limitPaise: 50_000, approverNames: ['Sunita', 'Anil Shah'] },
  } satisfies SessionResponse,
  summary: {
    session,
    terminal,
    cashier,
    billsToday: 5,
    salesTodayPaise: 128_600,
    nextBillNoPreview: 'VP-C-2627-000213',
  } satisfies SessionSummaryResponse,
};

export const catalogFixtures = {
  catalog: {
    serverTime: '2026-11-28T05:10:00.000Z',
    categories: [{ id: 1, name: 'Vegetables', icon: 'tomato', sortOrder: 1 }],
    products: [
      {
        id: 1,
        name: 'Tomato',
        nameHi: 'Tamatar',
        nameDev: 'टमाटर',
        categoryId: 1,
        unit: 'kg',
        pricePaise: 4_000,
        trackStock: true,
        available: true,
        favourite: true,
        icon: 'tomato',
        priceChangedAt: '2026-11-28T05:09:58.900Z',
        onHandMilli: 18_500,
        out: false,
      },
      {
        id: 12,
        name: 'Coriander',
        nameHi: 'Dhaniya',
        nameDev: null,
        categoryId: 1,
        unit: 'bunch',
        pricePaise: 1_000,
        trackStock: false,
        available: false,
        favourite: false,
        icon: null,
        priceChangedAt: null,
        onHandMilli: null,
        out: true,
      },
    ],
  } satisfies CatalogResponse,
};

export const customersFixtures = {
  lookup: {
    items: [
      {
        id: 481,
        mobile: '9833344556',
        name: 'Asha Patil',
        nameIsPlaceholder: false,
        udhaarDuePaise: 120_000,
        exact: true,
      },
    ],
  } satisfies CustomerLookupResponse,
};

export const salesFixtures = {
  createRequest: {
    txn: 'POS-01-mf3k2a-x7q2',
    lines: [
      { productId: 1, qtyMilli: 1_500, unitPricePaise: 4_000, entryMode: 'scale' },
      { productId: 7, qtyMilli: 2_000, unitPricePaise: 6_000, entryMode: 'count' },
      { productId: 3, qtyMilli: 2_000, unitPricePaise: 3_500, entryMode: 'typed_weight' },
    ],
    payment: { mode: 'cash', cashTenderedPaise: 50_000 },
    expectedTotalPaise: 25_000,
    customer: { mobile: '9833344556', name: 'Asha Patil' },
    delivery: 'print',
  } satisfies CreateSaleRequest,
  created: {
    ...bill,
    replayed: false,
    nextBillNoPreview: 'VP-C-2627-000206',
  } satisfies SaleResponse,
  replayed: {
    ...bill,
    replayed: true,
    nextBillNoPreview: 'VP-C-2627-000206',
  } satisfies SaleResponse,
};

export const billsFixtures = {
  detail: bill,
  editedDetail: editedBill,
  list: {
    items: [
      {
        billNo: 'VP-C-2627-000205',
        status: 'edited',
        rev: 2,
        createdAt: '2026-11-28T04:58:00.000Z',
        businessDate: '2026-11-28',
        cashier: { code: 'CSH-001', shortName: 'Ramesh' },
        terminal: { code: 'POS-01', name: 'Counter 1' },
        customerName: 'Asha Patil',
        customerMobile: '9833344556',
        itemCount: 2,
        paymentModes: ['cash'],
        totalPaise: 19_000,
      },
    ],
    nextCursor: null,
    summary: { count: 1, totalPaise: 19_000 },
    scopeCounts: { mine: 1, counter: 1, all: 4 },
  } satisfies BillListResponse,
  setCustomerRequest: { mobile: '9833344556', name: 'Asha Patil' } satisfies SetBillCustomerRequest,
  reprint: {
    bill,
    duplicate: true,
    reprintedAt: '2026-11-28T06:00:00.000Z',
  } satisfies ReprintResponse,
};

export const editsFixtures = {
  refundRequest: {
    expectRev: 1,
    lines: [{ lineNo: 1, qtyMilli: 0 }],
    reason: 'customer_changed_mind',
    settlementMode: 'cash',
    approvalPin: '4321',
  } satisfies CreateBillEditRequest,
  refund: {
    edit: {
      toRev: 2,
      deltaPaise: -6_000,
      settlementMode: 'cash',
      creditNoteNo: 'VP-R-2627-000045',
      status: 'edited',
      approvedByName: 'Sunita Rao',
      approvalReason: 'billed_by_other',
    },
    receiptMark: 'REVISED',
    bill: editedBill,
  } satisfies BillEditResponse,
};

export const metaFixtures = {
  meta: {
    minClientVersion: '2026.12.1',
    serverRelease: 'pos-api@2026.12.05-1',
    serverTime: '2026-11-28T05:10:00.000Z',
  } satisfies MetaResponse,
};
