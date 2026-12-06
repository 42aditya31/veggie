import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useKeyAction, useRuntime, useUiStore } from '@/features/shell';
import { isApiError } from '@/shared/api/api-error';
import { useCurrentSession } from '@/shared/api/queries';

import type { Me } from './api/save-edit';
import { saveEdit } from './api/save-edit';
import { useBill } from './api/use-bills';
import { BillDetailPane, canEdit } from './components/BillDetailPane';
import styles from './components/BillHistory.module.css';
import { BillList } from './components/BillList';

/** Bill history (05 §C.8): below the top bar, the list and the selected bill (lazy chunk). */
export default function BillHistoryOverlay() {
  const history = useUiStore((s) => s.history);
  const qc = useQueryClient();
  const { connectivity } = useRuntime();
  const session = useCurrentSession().data;
  const selected = history.kind === 'closed' ? null : history.selected;
  const bill = useBill(selected);
  const ui = useUiStore.getState;
  const draft = history.kind === 'edit' ? history.draft : null;
  const me: Me | undefined =
    session === undefined
      ? undefined
      : {
          role: session.cashier.role,
          code: session.cashier.code,
          limitPaise: session.edit.limitPaise,
          approverNames: session.edit.approverNames,
        };

  // A bill that no longer exists: say so and refresh the list (05 §C.8.3).
  useEffect(() => {
    if (bill.isError && isApiError(bill.error) && bill.error.code === 'NOT_FOUND') {
      ui().toast('Bill not found');
      ui().selectBill(null);
    }
  }, [bill.isError, bill.error, ui]);

  useKeyAction('historyClose', () => {
    ui().closeHistory();
  });
  useKeyAction('historyEdit', () => {
    if (bill.data !== undefined && canEdit(bill.data))
      ui().startEdit({ billNo: bill.data.billNo, rev: bill.data.rev });
  });
  useKeyAction('editCancel', () => {
    ui().cancelEdit();
  });
  useKeyAction('editSave', () => {
    if (bill.data !== undefined && me !== undefined)
      void saveEdit({ qc, connectivity, bill: bill.data, me });
  });
  useKeyAction('editPinDigit', ({ digit }) => {
    if (draft !== null) ui().patchDraft({ pin: (draft.pin + digit).slice(0, 4), pinMessage: null });
  });
  useKeyAction('editPinBackspace', () => {
    if (draft !== null) ui().patchDraft({ pin: draft.pin.slice(0, -1) });
  });

  if (history.kind === 'closed') return null;
  return (
    <div className={styles.overlay}>
      <BillList
        scope={history.scope}
        q={history.q}
        selected={history.selected}
        editing={draft !== null}
      />
      <BillDetailPane
        bill={bill.data}
        me={me}
        draft={draft}
        loading={selected !== null && bill.isPending}
      />
    </div>
  );
}
