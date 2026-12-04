import type { EmployeeDetail, PayEmployeeRequest } from '@vp/admin-contracts';
import { advanceInstalmentPaise, formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useId, useState } from 'react';

import { isApiError, useIdempotencyKey } from '@/shared/api';
import { parseAmountInput } from '@/shared/lib/format';
import { Button, ChipGroup, TextField, toastBus } from '@/shared/ui';

import { usePayEmployee } from '../api/mutations';
import { acceptAmountText, firstName, type PayKind, validatePayment } from '../model/forms';
import styles from './Employees.module.css';

type Mode = PayEmployeeRequest['mode'];
type Months = 1 | 2 | 3 | 4 | 6;

const KINDS: readonly { value: PayKind; label: string }[] = [
  { value: 'salary', label: 'Salary' },
  { value: 'advance', label: 'Advance' },
  { value: 'bonus', label: 'Bonus' },
];
const KIND_LABEL: Record<PayKind, string> = {
  salary: 'Salary',
  advance: 'Advance',
  bonus: 'Bonus',
};
export const MONTHS: readonly { value: Months; label: string }[] = [
  { value: 1, label: '1 month' },
  { value: 2, label: '2 months' },
  { value: 3, label: '3 months' },
  { value: 4, label: '4 months' },
  { value: 6, label: '6 months' },
];
export const MODES: readonly { value: Mode; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank', label: 'Bank' },
];
const SERVER_LINE = ['SALARY_ALREADY_PAID', 'SALARY_EXCEEDS_REMAINING', 'ADVANCE_EXCEEDS_SALARY'];

/**
 * The drawer's pay form (03 C.13, Owner, active employee): defaults from the salary card,
 * validation after the first press, Idempotency-Key per action (#46).
 */
export function PayForm({
  employee,
  card,
  onDone,
}: {
  employee: EmployeeDetail;
  card: { leftPaise: number; payMonth: string };
  onDone: () => void;
}): ReactElement {
  const titleId = useId();
  const pay = usePayEmployee();
  const idem = useIdempotencyKey();
  const [kind, setKind] = useState<PayKind>(card.leftPaise > 0 ? 'salary' : 'advance');
  const leftText = card.leftPaise > 0 ? String(card.leftPaise / 100) : '';
  const [amount, setAmount] = useState(leftText);
  const [reference, setReference] = useState('');
  const [months, setMonths] = useState<Months>(1);
  const [mode, setMode] = useState<Mode>(employee.details.paysCashOnly ? 'cash' : 'upi');
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const salary = employee.monthlySalaryPaise ?? 0;
  const amountPaise = parseAmountInput(amount);
  const clientError = validatePayment(kind, amount, card, salary);
  const shown = (attempted ? clientError : null) ?? serverError;

  const change = (apply: () => void) => {
    apply();
    setServerError(null);
  };

  let advanceNote = 'Booked under Staff advances in expenses';
  if (amountPaise !== null) {
    advanceNote = `${formatInr(advanceInstalmentPaise(amountPaise, months))} a month will be deducted from salary · booked under Staff advances in expenses`;
  }

  const onConfirm = () => {
    setAttempted(true);
    if (clientError !== null || amountPaise === null || pay.isPending) return;
    const ref = reference.trim();
    const body: PayEmployeeRequest = {
      kind,
      amountPaise,
      mode,
      ...(ref === '' ? {} : { reference: ref }),
      ...(kind === 'advance' ? { recoveryMonths: months } : {}),
    };
    void pay.mutateAsync({ code: employee.code, body, key: idem.keyFor(body) }).then(
      () => {
        idem.reset();
        toastBus.show({
          text: `${KIND_LABEL[kind]} ${formatInr(amountPaise)} paid to ${firstName(employee.name)}`,
        });
        onDone();
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        if (error.code === 'NO_OPEN_PAY_PERIOD') {
          toastBus.show({ tone: 'error', text: 'Open the next pay month first.' });
        } else if (error.code === 'EMPLOYEE_INACTIVE') {
          toastBus.show({ tone: 'error', text: error.message });
        } else if (SERVER_LINE.includes(error.code)) {
          setServerError(error.message);
        } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
          setServerError(error.message);
        }
      },
    );
  };

  return (
    <form
      className={styles.form}
      aria-labelledby={titleId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm();
      }}
    >
      <span id={titleId} className="vp-visually-hidden">
        Pay
      </span>
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Payment type</span>
        <ChipGroup
          label="Payment type"
          value={kind}
          onChange={(next) => {
            change(() => {
              setKind(next);
              if (next === 'salary') setAmount(leftText);
            });
          }}
          options={KINDS}
        />
      </div>
      <div className={styles.twoCols}>
        <TextField
          label="Amount"
          affix="₹"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          error={shown !== null && clientError !== null}
          onChange={(event) => {
            const next = acceptAmountText(event.target.value);
            if (next !== null)
              change(() => {
                setAmount(next);
              });
          }}
        />
        <TextField
          label="Reference (optional)"
          placeholder="UPI ref, NEFT no., voucher"
          maxLength={80}
          value={reference}
          onChange={(event) => {
            change(() => {
              setReference(event.target.value);
            });
          }}
        />
      </div>
      {kind === 'advance' ? (
        <div className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>Recover from salary over</span>
          <ChipGroup
            label="Recover from salary over"
            value={months}
            onChange={setMonths}
            options={MONTHS}
          />
          <p className={styles.note}>{advanceNote}</p>
        </div>
      ) : null}
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Paid by</span>
        <ChipGroup label="Paid by" value={mode} onChange={setMode} options={MODES} />
      </div>
      {shown === null ? null : (
        <p className={styles.errorLine} role="alert">
          <Icon name="xCircle" />
          {shown}
        </p>
      )}
      <div className={styles.actions}>
        <Button variant="secondary" size={44} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size={44} loading={pay.isPending}>
          {amountPaise === null ? 'Confirm payment' : `Confirm payment · ${formatInr(amountPaise)}`}
        </Button>
      </div>
    </form>
  );
}
