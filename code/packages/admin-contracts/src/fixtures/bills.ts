import type {
  BillDetailResponse,
  BillRow,
  BillsResponse,
  EditLog,
  ReprintResponse,
} from '../bills';

/** Pooja's bill, made smaller once on Counter 2 with ₹40 back in cash (04 #31, #32). */
const edit = {
  toRev: 2,
  at: '2026-12-02T08:00:00.000Z',
  editor: { code: 'CSH-002', shortName: 'Ravi' },
  terminalCode: 'POS-02',
  removed: [{ productName: 'Tomato', unit: 'kg', qtyMilli: 500 }],
  added: [],
  fromTotalPaise: 10_050,
  toTotalPaise: 6_050,
  deltaPaise: -4_000,
  settlementMode: 'cash',
  creditNoteNo: 'VP-R-2627-000004',
  approverName: 'Pooja (CSH-001)',
  reason: 'Wrong quantity',
} satisfies EditLog;

const edited = {
  billNo: 'VP-C-2627-000213',
  createdAt: '2026-12-02T06:00:00.000Z',
  businessDate: '2026-12-02',
  status: 'edited',
  rev: 2,
  terminal: { code: 'POS-01', name: 'Counter 1' },
  cashier: { code: 'CSH-001', shortName: 'Pooja' },
  customerName: 'Walk-in',
  customerMobile: null,
  itemCount: 2,
  payments: { cashNetPaise: 6_050, upiNetPaise: 0, creditNetPaise: 0 },
  totalPaise: 6_050,
} satisfies BillRow;

const completed = {
  billNo: 'VP-C-2627-000214',
  createdAt: '2026-12-02T06:10:00.000Z',
  businessDate: '2026-12-02',
  status: 'completed',
  rev: 1,
  terminal: { code: 'POS-01', name: 'Counter 1' },
  cashier: { code: 'CSH-001', shortName: 'Pooja' },
  customerName: 'Meena Joshi',
  customerMobile: '9820011111',
  itemCount: 3,
  payments: { cashNetPaise: 0, upiNetPaise: 20_000, creditNetPaise: 10_000 },
  totalPaise: 30_000,
} satisfies BillRow;

/** Example data for #31–#33 (13 §9). */
export const billsFixtures = {
  list: {
    items: [completed, edited],
    nextCursor: 'eyJ0IjoiMjAyNi0xMi0wMlQwNjowMDowMC4wMDBaIiwiaSI6MTJ9',
    summary: {
      bills: 2,
      salesPaise: 36_050,
      cashNetPaise: 6_050,
      upiNetPaise: 20_000,
      udhaarPaise: 10_000,
      editCount: 1,
      refundedPaise: 4_000,
    },
  } satisfies BillsResponse,
  listWithEdits: {
    items: [{ ...edited, edits: [edit] }],
    nextCursor: null,
    summary: {
      bills: 1,
      salesPaise: 6_050,
      cashNetPaise: 6_050,
      upiNetPaise: 0,
      udhaarPaise: 0,
      editCount: 1,
      refundedPaise: 4_000,
    },
  } satisfies BillsResponse,
  detail: {
    bill: { ...edited, edits: [edit] },
    lines: [
      {
        lineNo: 1,
        productId: 12,
        productName: 'Tomato',
        productNameHi: 'टमाटर',
        unit: 'kg',
        unitPricePaise: 4_000,
        qtyMilli: 1_000,
        amountPaise: 4_000,
      },
      {
        lineNo: 2,
        productId: 31,
        productName: 'Coriander',
        productNameHi: null,
        unit: 'bunch',
        unitPricePaise: 2_000,
        qtyMilli: 1_000,
        amountPaise: 2_000,
      },
    ],
    subtotalPaise: 6_000,
    roundOffPaise: 50,
    totalPaise: 6_050,
    firstTotalPaise: 10_050,
    latestCreditNoteNo: 'VP-R-2627-000004',
    payments: [
      {
        rev: 1,
        direction: 'sale',
        mode: 'cash',
        amountPaise: 10_050,
        businessDate: '2026-12-02',
        createdAt: '2026-12-02T06:00:00.000Z',
      },
      {
        rev: 2,
        direction: 'refund',
        mode: 'cash',
        amountPaise: 4_000,
        businessDate: '2026-12-02',
        createdAt: '2026-12-02T08:00:00.000Z',
      },
    ],
    creditNotes: [
      {
        cnNo: 'VP-R-2627-000004',
        amountPaise: 4_000,
        mode: 'cash',
        createdAt: '2026-12-02T08:00:00.000Z',
      },
    ],
    cashier: { code: 'CSH-001', shortName: 'Pooja', name: 'Pooja Sharma' },
    terminal: { code: 'POS-01', name: 'Counter 1' },
    reprintCount: 0,
  } satisfies BillDetailResponse,
  reprintResponse: { billNo: 'VP-C-2627-000213', reprintCount: 1 } satisfies ReprintResponse,
};
