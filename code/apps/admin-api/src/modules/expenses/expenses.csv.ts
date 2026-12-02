import { formatDate, formatRupeesPlain } from '@vp/domain';

import { csvFile } from '@/shared/csv';

import type { BookRow } from './expenses.repository';

/** The export's header row, exactly as the design names it (04 #57 [Confirmed]). */
export const EXPENSES_CSV_HEADER = [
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

/** The "Export CSV" file for the filtered rows (04 #57): one line per row, header only if none. */
export function expensesCsv(rows: readonly BookRow[], categoryNames: ReadonlyMap<number, string>) {
  return csvFile(
    EXPENSES_CSV_HEADER,
    rows.map((row) => [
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
  );
}
