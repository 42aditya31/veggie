import {
  CreateCashierRequest,
  type CreateCashierResponse,
  type TerminalRow,
} from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { useEmployeesQuery } from '@/features/employees';
import { isApiError } from '@/shared/api';
import { Button, ChipGroup, ErrorState, Modal, Skeleton, TextField } from '@/shared/ui';

import { useCreateCashier } from '../api/mutations';
import { counterChipLabel } from '../model/terminal-view';
import styles from './Terminals.module.css';

type CashierRole = CreateCashierRequest['role'];

const NONE = '';
const PIN_MESSAGE = 'PIN must be 4 digits.';

/** A random 4-digit PIN from the browser's CSPRNG, editable before saving (03 C.15). */
export function randomPin(): string {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(1000 + (n % 9000));
}

/**
 * "Create cashier" (03 C.15, #78). The PIN is checked for uniqueness by the server; the answer
 * carries it once, for the PIN-once dialog.
 */
export function CreateCashierModal({
  terminals,
  onClose,
  onCreated,
}: {
  terminals: readonly TerminalRow[];
  onClose: () => void;
  onCreated: (result: CreateCashierResponse) => void;
}): ReactElement {
  const employees = useEmployeesQuery({});
  const create = useCreateCashier();
  const [employeeCode, setEmployeeCode] = useState(NONE);
  const [name, setName] = useState('');
  const [pin, setPin] = useState(randomPin);
  const [role, setRole] = useState<CashierRole>('cashier');
  const [terminalCode, setTerminalCode] = useState(NONE);
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const free = (employees.data?.items ?? []).filter(
    (e) => e.status === 'active' && e.posLogin === null,
  );
  let clientError: string | null = null;
  if (employeeCode === NONE && name.trim() === '')
    clientError = 'Enter a name or link an employee.';
  else if (!/^\d{4}$/.test(pin)) clientError = PIN_MESSAGE;
  const shown = (attempted ? clientError : null) ?? serverError;
  const clear = () => {
    setServerError(null);
  };

  const onSubmit = () => {
    setAttempted(true);
    if (clientError !== null || create.isPending) return;
    const body = CreateCashierRequest.safeParse({
      employeeCode: employeeCode === NONE ? null : employeeCode,
      name: name.trim(),
      pin,
      role,
      terminalCode: terminalCode === NONE ? null : terminalCode,
    });
    if (!body.success) {
      setServerError(body.error.issues[0]?.message ?? '');
      return;
    }
    void create.mutateAsync(body.data).then(onCreated, (error: unknown) => {
      if (
        isApiError(error) &&
        error.status < 500 &&
        !['NETWORK', 'FORBIDDEN'].includes(error.code)
      ) {
        setServerError(error.message);
      }
    });
  };

  return (
    <Modal title="Create cashier" width={560} onClose={onClose}>
      <form
        className={styles.modalBody}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <p className={styles.sub}>
          Gets the next cashier ID automatically. Every bill and edit is logged to it.
        </p>
        <div className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>Link to employee</span>
          {employees.isError && !employees.data ? (
            <ErrorState
              onRetry={() => void employees.refetch()}
              requestId={isApiError(employees.error) ? employees.error.requestId : null}
            />
          ) : !employees.data ? (
            <Skeleton width="100%" height={32} />
          ) : (
            <ChipGroup
              label="Link to employee"
              value={employeeCode}
              onChange={(code) => {
                setEmployeeCode(code);
                clear();
                const picked = free.find((e) => e.code === code);
                if (picked) {
                  setName(picked.name);
                  setRole(picked.designation === 'Store manager' ? 'manager' : 'cashier');
                }
              }}
              options={[
                { value: NONE, label: 'Not on staff list' },
                ...free.map((e) => ({
                  value: e.code,
                  label: `${e.name.split(' ')[0] ?? e.name} · ${e.code}`,
                })),
              ]}
            />
          )}
        </div>
        <TextField
          label="Name"
          placeholder="Full name"
          maxLength={80}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            clear();
          }}
        />
        <TextField
          label="4-digit PIN"
          className={styles.pinInput}
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(event) => {
            setPin(event.target.value.replace(/\D/g, ''));
            clear();
          }}
        />
        <div className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>Role</span>
          <ChipGroup
            label="Role"
            value={role}
            onChange={setRole}
            options={[
              { value: 'cashier', label: 'Cashier' },
              { value: 'manager', label: 'Manager · can approve edits' },
            ]}
          />
        </div>
        <div className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>Assign to counter (optional)</span>
          <ChipGroup
            label="Assign to counter (optional)"
            value={terminalCode}
            onChange={(code) => {
              setTerminalCode(code);
              clear();
            }}
            options={[
              { value: NONE, label: 'Not now' },
              ...terminals
                .filter((t) => !t.locked)
                .map((t) => ({ value: t.code, label: counterChipLabel(t) })),
            ]}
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
          <Button type="submit" size={44} loading={create.isPending}>
            Create cashier
          </Button>
        </div>
      </form>
    </Modal>
  );
}
