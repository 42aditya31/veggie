import type { ExpenseDetail, ExpenseRow } from '@vp/admin-contracts';

import type { BookRow } from './expenses.repository';

/** Expense book rows as the API returns them (04 §C.12 ExpenseRow). Amounts are not masked. */

/** "Overdue" is computed, never stored: unpaid and due before today [Confirmed]. */
export function toExpenseRow(row: BookRow, today: string): ExpenseRow {
  return {
    code: row.code,
    source: row.source,
    date: row.entry_date,
    payee: row.payee,
    categoryId: row.category_id,
    mode: row.mode,
    reference: row.reference,
    note: row.note,
    enteredBy:
      row.entered_by_user_id === null || row.entered_by_name === null
        ? null
        : { id: row.entered_by_user_id, name: row.entered_by_name },
    amountPaise: row.amount_paise,
    status: row.status,
    dueOn: row.due_on,
    overdue: row.status === 'unpaid' && row.due_on !== null && row.due_on < today,
    hasPhoto: row.photo_file_id !== null,
    photoFileId: row.photo_file_id,
    employeeCode: row.employee_code,
  };
}

export function toExpenseDetail(
  row: BookRow,
  today: string,
  extra: Pick<ExpenseDetail, 'photo' | 'version'>,
): ExpenseDetail {
  return {
    ...toExpenseRow(row, today),
    expenseDate: row.expense_date,
    paidOn: row.paid_on,
    ...extra,
  };
}
