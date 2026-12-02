import { formatDate, formatRupeesPlain } from '@vp/domain';

import { CSV_BOM, csvLine } from '@/shared/csv';

import type { BookRow } from './expenses.repository';

/** The export's header row, exactly as the design names it (04 #57 [Confirmed]). */
const HEADER = [
  'Date',
  'Entry',
  'Paid to',
  'Category',
  'Mode',
  'Reference',
  'Note',
  'Amount',
  'Status',
  'Due date',
  'Entered by',
  'Bill photo',
] as const;

const MODE_LABELS = { cash: 'Cash', upi: 'UPI', bank: 'Bank', card: 'Card' } as const;

/** How the "Export CSV" file starts (04 #57); without rows this is the whole file. */
export const expensesCsvHead = (): string => `${CSV_BOM}${csvLine(HEADER)}`;

/** One line per row. */
export const expensesCsvLines = (
  rows: readonly BookRow[],
  categoryNames: ReadonlyMap<number, string>,
): string =>
  rows
    .map((row) =>
      csvLine([
        formatDate(row.entry_date),
        row.code,
        row.payee,
        categoryNames.get(row.category_id) ?? '',
        MODE_LABELS[row.mode],
        row.reference,
        row.note,
        formatRupeesPlain(row.amount_paise),
        row.status === 'paid' ? 'Paid' : 'To pay',
        row.due_on === null ? '' : formatDate(row.due_on),
        row.entered_by_name ?? 'Payroll',
        row.photo_file_id === null ? 'No' : 'Yes',
      ]),
    )
    .join('');
