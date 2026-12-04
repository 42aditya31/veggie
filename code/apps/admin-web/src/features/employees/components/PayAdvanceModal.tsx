import type { PayAdvanceRequest } from '@vp/admin-contracts';
import { advanceInstalmentPaise, formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { isApiError, useIdempotencyKey } from '@/shared/api';
import { parseAmountInput } from '@/shared/lib/format';
import {
  Button,
  ChipGroup,
  ErrorState,
  Modal,
  Select,
  Skeleton,
  TextField,
  toastBus,
} from '@/shared/ui';

import { usePayAdvance } from '../api/mutations';
import { useAdvanceOptionsQuery } from '../api/queries';
import { acceptAmountText, firstName } from '../model/forms';
import styles from './Employees.module.css';
import { MASKED } from './masked';
import { MODES, MONTHS } from './PayForm';

type Mode = PayAdvanceRequest['mode'];
type Months = PayAdvanceRequest['recoveryMonths'];

/**
 * "Pay advance" (03 C.14; owned by employees, used on Employees and Expenses). #53 lists the
 * active employees; #50 pays (Idem). The Manager sees the advance but not the salary.
 */
export function PayAdvanceModal({
  initialCode,
  onClose,
}: {
  /** Prefilled from a drawer (`?advance={code}`); null for "new". */
  initialCode: string | null;
  onClose: () => void;
}): ReactElement {
  const options = useAdvanceOptionsQuery(true);
  const pay = usePayAdvance();
  const idem = useIdempotencyKey();
  const [code, setCode] = useState(initialCode ?? '');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [months, setMonths] = useState<Months>(2);
  const [mode, setMode] = useState<Mode>('cash');
  const [modeSetFor, setModeSetFor] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const items = options.data?.items ?? [];
  const employee = items.find((o) => o.code === code);
  // A prefilled or chosen employee sets "Paid by": Cash when they are paid cash only (03 C.14).
  if (employee !== undefined && modeSetFor !== employee.code) {
    setModeSetFor(employee.code);
    setMode(employee.paysCashOnly ? 'cash' : initialCode === employee.code ? 'upi' : mode);
  }
  const amountPaise = parseAmountInput(amount);
  const salary = employee?.monthlySalaryPaise;

  let clientError: string | null = null;
  if (employee === undefined) clientError = 'Pick the employee.';
  else if (amountPaise === null) clientError = 'Enter the amount.';
  else if (salary !== undefined && amountPaise > salary) {
    clientError = `An advance can’t be more than one month’s salary (${formatInr(salary)}).`;
  } else if (reason.trim() === '') clientError = 'Add a short reason.';
  const shown = (attempted ? clientError : null) ?? serverError;

  let context: string | null = null;
  if (employee !== undefined) {
    const emi =
      employee.advanceEmiPaise > 0 ? ` (${formatInr(employee.advanceEmiPaise)} / month)` : '';
    context = `Salary ${salary === undefined ? MASKED : formatInr(salary)} · advance running ${formatInr(employee.advanceBalancePaise)}${emi}`;
  }

  let plan = 'Pick how many months to recover it over.';
  if (amountPaise !== null) {
    const per = advanceInstalmentPaise(amountPaise, months);
    plan = `${formatInr(per)} a month deducted from salary`;
    if (salary !== undefined && employee !== undefined) {
      const net = salary - Math.min(salary, employee.advanceEmiPaise + per);
      plan += ` · net salary becomes ${formatInr(net)}`;
    }
  }

  const change = (apply: () => void) => {
    apply();
    setServerError(null);
  };

  const onSubmit = () => {
    setAttempted(true);
    if (clientError !== null || employee === undefined || amountPaise === null) return;
    if (pay.isPending) return;
    const ref = reference.trim();
    const body: PayAdvanceRequest = {
      employeeCode: employee.code,
      amountPaise,
      reason: reason.trim(),
      recoveryMonths: months,
      mode,
      ...(ref === '' ? {} : { reference: ref }),
    };
    void pay.mutateAsync({ body, key: idem.keyFor(body) }).then(
      (saved) => {
        idem.reset();
        toastBus.show({
          text: `Advance ${formatInr(amountPaise)} paid to ${firstName(employee.name)} · ${formatInr(saved.advance.perMonthPaise)} / month from salary`,
        });
        onClose();
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        if (error.code === 'NO_OPEN_PAY_PERIOD') {
          toastBus.show({ tone: 'error', text: 'Open the next pay month first.' });
        } else if (error.code === 'EMPLOYEE_INACTIVE') {
          toastBus.show({ tone: 'error', text: error.message });
        } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
          setServerError(error.message);
        }
      },
    );
  };

  return (
    <Modal title="Pay advance" width={520} onClose={onClose}>
      {options.data === undefined ? (
        <div className={styles.modalBody}>
          <p className={styles.modalSub}>
            Booked under Staff advances in expenses and recovered from salary.
          </p>
          {options.isError ? (
            <ErrorState
              onRetry={() => void options.refetch()}
              requestId={isApiError(options.error) ? options.error.requestId : null}
            />
          ) : (
            <Skeleton width="100%" height={220} />
          )}
        </div>
      ) : (
        <form
          className={styles.modalBody}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <p className={styles.modalSub}>
            Booked under Staff advances in expenses and recovered from salary.
          </p>
          <Select
            label="Employee"
            value={employee === undefined ? '' : employee.code}
            onChange={(value) => {
              change(() => {
                setCode(value);
              });
            }}
            options={[
              { value: '', label: 'Select employee' },
              ...items.map((o) => ({ value: o.code, label: `${o.name} · ${o.designation}` })),
            ]}
          />
          {context === null ? null : <p className={styles.note}>{context}</p>}
          <div className={styles.twoCols}>
            <TextField
              label="Amount"
              affix="₹"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => {
                const next = acceptAmountText(event.target.value);
                if (next !== null)
                  change(() => {
                    setAmount(next);
                  });
              }}
            />
            <TextField
              label="Reason"
              placeholder="e.g. Medical, school fees"
              maxLength={120}
              value={reason}
              onChange={(event) => {
                change(() => {
                  setReason(event.target.value);
                });
              }}
            />
          </div>
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Recover from salary over</span>
            <ChipGroup
              label="Recover from salary over"
              value={months}
              onChange={setMonths}
              options={MONTHS}
            />
            <p className={styles.note}>{plan}</p>
          </div>
          <div className={styles.twoCols}>
            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Paid by</span>
              <ChipGroup label="Paid by" value={mode} onChange={setMode} options={MODES} />
            </div>
            <TextField
              label="Reference (optional)"
              placeholder="UPI ref, voucher no."
              maxLength={80}
              value={reference}
              onChange={(event) => {
                setReference(event.target.value);
              }}
            />
          </div>
          {shown === null ? null : (
            <p className={styles.errorLine} role="alert">
              <Icon name="xCircle" />
              {shown}
            </p>
          )}
          <div className={styles.actions}>
            <Button variant="secondary" size={44} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size={44} loading={pay.isPending}>
              {amountPaise === null ? 'Pay advance' : `Pay advance · ${formatInr(amountPaise)}`}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
