import type {
  CashierRow,
  CashiersResponse,
  CreateCashierRequest,
  CreateCashierResponse,
  CreateTerminalRequest,
  EnableCashierResponse,
  PairingCodeResponse,
  ResetCashierPinResponse,
  TerminalRow,
  TerminalsResponse,
  UpdateTerminalRequest,
} from '../pos-admin';

/** Counter 1: a paired, online counter with Pooja billing (04 #68). */
const counterBilling = {
  code: 'POS-01',
  name: 'Counter 1',
  location: 'Main counter · entrance',
  deviceLabel: 'Windows PC · 80 mm USB printer',
  printerWidthMm: 80,
  locked: false,
  status: 'billing',
  isOnline: true,
  paired: true,
  deviceLastSeenAt: '2026-12-02T06:59:40.000Z',
  assignedCashier: { code: 'CSH-001', shortName: 'Pooja', name: 'Pooja Sharma' },
  signedIn: {
    cashierCode: 'CSH-001',
    shortName: 'Pooja',
    name: 'Pooja Sharma',
    since: '2026-12-02T03:00:00.000Z',
  },
  billsToday: 42,
  salesTodayPaise: 1_254_000,
  lastBillAt: '2026-12-02T06:58:10.000Z',
  hasActivePairingCode: false,
  version: 1_764_655_200_000,
} satisfies TerminalRow;

/** Counter 3: added, never paired. */
const counterNew = {
  code: 'POS-03',
  name: 'Counter 3',
  location: 'Not set',
  deviceLabel: 'Not paired yet',
  printerWidthMm: 80,
  locked: false,
  status: 'offline',
  isOnline: false,
  paired: false,
  deviceLastSeenAt: null,
  assignedCashier: null,
  signedIn: null,
  billsToday: 0,
  salesTodayPaise: 0,
  lastBillAt: null,
  hasActivePairingCode: true,
  version: 1_764_655_300_000,
} satisfies TerminalRow;

const cashierPooja = {
  code: 'CSH-001',
  name: 'Pooja Sharma',
  shortName: 'Pooja',
  role: 'cashier',
  active: true,
  employee: { code: 'EMP-004' },
  counterNow: { terminalCode: 'POS-01', terminalName: 'Counter 1' },
  assignedTerminal: { code: 'POS-01', name: 'Counter 1' },
  today: {
    bills: 42,
    salesPaise: 1_254_000,
    averageBillPaise: 29_857,
    edits: 1,
    refundedPaise: 4_000,
  },
} satisfies CashierRow;

const cashierNew = {
  code: 'CSH-005',
  name: 'Ravi Kumar',
  shortName: 'Ravi',
  role: 'cashier',
  active: true,
  employee: null,
  counterNow: null,
  assignedTerminal: null,
  today: { bills: 0, salesPaise: 0, averageBillPaise: null, edits: 0, refundedPaise: 0 },
} satisfies CashierRow;

/** Example data for #68–#81 (13 §9). */
export const posAdminFixtures = {
  terminals: {
    items: [counterBilling, counterNew],
    summary: {
      terminalsTotal: 2,
      onlineUnlocked: 1,
      billingNow: 1,
      counterSalesTodayPaise: 1_254_000,
      billsToday: 42,
      billEditsToday: 1,
      refundedTodayPaise: 4_000,
      nextTerminalCode: 'POS-04',
    },
  } satisfies TerminalsResponse,
  createTerminalRequest: { name: 'Counter 3' } satisfies CreateTerminalRequest,
  terminal: counterNew,
  updateTerminalRequest: { printerWidthMm: 58 } satisfies UpdateTerminalRequest,
  terminalStale412: {
    error: {
      code: 'PRECONDITION_FAILED',
      message: 'Updated elsewhere. Showing the latest.',
      requestId: 'req-0001',
      details: { current: counterBilling },
    },
  },
  duplicateTerminalName409: {
    error: {
      code: 'DUPLICATE_TERMINAL_NAME',
      message: 'A counter with this name already exists.',
      requestId: 'req-0002',
    },
  },
  cashiers: {
    items: [cashierPooja, cashierNew],
    summary: { active: 2, onDuty: 1, disabled: 0, nextCashierCode: 'CSH-006' },
  } satisfies CashiersResponse,
  createCashierRequest: {
    name: 'Ravi Kumar',
    pin: '4827',
    role: 'cashier',
    terminalCode: null,
  } satisfies CreateCashierRequest,
  createCashierResponse: { cashier: cashierNew, pin: '4827' } satisfies CreateCashierResponse,
  enableCashierResponse: {
    cashier: { ...cashierNew, active: true },
    pin: '6031',
  } satisfies EnableCashierResponse,
  duplicateCashierPin409: {
    error: {
      code: 'DUPLICATE_CASHIER_PIN',
      message: 'Pick a different PIN. Another cashier uses it.',
      requestId: 'req-0003',
    },
  },
  pairingCodeResponse: {
    code: 'K7QM-3XTP',
    expiresAt: '2026-12-02T06:15:00.000Z',
  } satisfies PairingCodeResponse,
  pinResetResponse: { cashierCode: 'CSH-003', pin: '4827' } satisfies ResetCashierPinResponse,
};
