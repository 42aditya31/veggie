import { useQueryClient } from '@tanstack/react-query';
import {
  EmployeeConflictDetails,
  UpdateEmployeeRequest,
  type EmployeeDetail,
} from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useId, useState } from 'react';

import { limitMobileDigits } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { Button, ConfirmDialog, TextField, Toggle, toastBus } from '@/shared/ui';

import { employeeKeys } from '../api/keys';
import { useUpdateEmployee } from '../api/mutations';
import {
  acceptAmountText,
  editFormFrom,
  type EditForm,
  firstName,
  toUpdateRequest,
  validateEdit,
} from '../model/forms';
import styles from './Employees.module.css';

type TextKey = Exclude<keyof EditForm, 'status' | 'salary'>;

const FIELDS: readonly { key: TextKey; label: string; max: number }[] = [
  { key: 'designation', label: 'Role / designation', max: 60 },
  { key: 'mobile', label: 'Mobile', max: 20 },
  { key: 'email', label: 'Email', max: 120 },
  { key: 'shiftText', label: 'Shift', max: 40 },
  { key: 'weeklyOff', label: 'Weekly off', max: 20 },
  { key: 'address', label: 'Address', max: 300 },
  { key: 'emergencyContact', label: 'Emergency contact', max: 120 },
  { key: 'idProofMasked', label: 'ID proof', max: 40 },
  { key: 'salaryAccountMasked', label: 'Salary account', max: 40 },
];

/**
 * "Edit details" (03 C.13, Owner): dirty fields + If-Match (#45). Making an employee with an
 * active POS login inactive asks first (C.18.2).
 */
export function EditDetailsForm({
  employee,
  onDirtyChange,
  onCancel,
  onDone,
}: {
  employee: EmployeeDetail;
  /** Lets the drawer ask "Discard changes?" before closing (03 C.18.2). */
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onDone: () => void;
}): ReactElement {
  const titleId = useId();
  const client = useQueryClient();
  const update = useUpdateEmployee();
  const [form, setForm] = useState<EditForm>(() => editFormFrom(employee));
  const [base, setBase] = useState(employee);
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const clientError = validateEdit(form);
  const dirty = Object.keys(toUpdateRequest(form, base)).length > 0;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  const shown = (attempted ? clientError : null) ?? serverError;

  const set = (patch: Partial<EditForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setServerError(null);
  };
  const setText = (key: TextKey, value: string) => {
    setForm((current) => {
      const next = { ...current };
      next[key] = value;
      return next;
    });
    setServerError(null);
  };

  const send = () => {
    setConfirming(false);
    const body = UpdateEmployeeRequest.safeParse(toUpdateRequest(form, base));
    if (!body.success) {
      setServerError(body.error.issues[0]?.message ?? '');
      return;
    }
    if (Object.keys(body.data).length === 0) {
      onDone();
      return;
    }
    const salaryChanged = body.data.monthlySalaryPaise;
    void update.mutateAsync({ code: base.code, version: base.version, body: body.data }).then(
      (saved) => {
        let text = `${firstName(base.name)} updated`;
        if (salaryChanged !== undefined) text += ` · new salary ${formatInr(salaryChanged)}`;
        if (saved.cashierDisabled && base.posLogin !== null) {
          text += ` · POS login ${base.posLogin.cashierCode} disabled`;
        }
        toastBus.show({ text });
        onDone();
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        if (error.code === 'PRECONDITION_FAILED') {
          const details = EmployeeConflictDetails.safeParse(error.details);
          if (details.success) {
            const latest = details.data.current;
            client.setQueryData(employeeKeys.detail(latest.code), latest);
            setBase(latest);
            setForm(editFormFrom(latest));
            setAttempted(false);
          } else {
            void client.invalidateQueries({ queryKey: employeeKeys.detail(base.code) });
          }
          toastBus.show({ tone: 'info', text: 'Updated elsewhere. Showing the latest.' });
        } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
          setServerError(error.message);
        }
      },
    );
  };

  const onSave = () => {
    setAttempted(true);
    if (clientError !== null || update.isPending) return;
    const deactivating = form.status === 'inactive' && base.status === 'active';
    if (deactivating && base.posLogin?.active === true) {
      setConfirming(true);
      return;
    }
    send();
  };

  return (
    <form
      className={`${styles.card} ${styles.editCard}`}
      aria-labelledby={titleId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <h3 id={titleId} className={styles.cardTitle}>
        Edit details
      </h3>
      <div className={styles.twoCols}>
        <TextField
          label="Role / designation"
          maxLength={60}
          value={form.designation}
          onChange={(event) => {
            set({ designation: event.target.value });
          }}
        />
        <TextField
          label="Monthly salary (₹)"
          inputMode="decimal"
          autoComplete="off"
          value={form.salary}
          onChange={(event) => {
            const next = acceptAmountText(event.target.value);
            if (next !== null) set({ salary: next });
          }}
        />
        {FIELDS.filter((f) => f.key !== 'designation').map((f) => (
          <TextField
            key={f.key}
            label={f.label}
            maxLength={f.max}
            inputMode={f.key === 'mobile' ? 'tel' : undefined}
            value={form[f.key]}
            onChange={(event) => {
              const typed = event.target.value;
              setText(f.key, f.key === 'mobile' ? limitMobileDigits(typed) : typed);
            }}
          />
        ))}
      </div>
      <Toggle
        checked={form.status === 'active'}
        label={form.status === 'active' ? 'Active employee' : 'Inactive · left the shop'}
        onChange={(active) => {
          set({ status: active ? 'active' : 'inactive' });
        }}
      />
      {shown === null ? null : (
        <p className={styles.errorLine} role="alert">
          <Icon name="xCircle" />
          {shown}
        </p>
      )}
      <div className={styles.actions}>
        <Button variant="secondary" size={44} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          size={44}
          loading={update.isPending}
          disabled={attempted && clientError !== null}
        >
          Save changes
        </Button>
      </div>
      {confirming && base.posLogin !== null ? (
        <ConfirmDialog
          title={`Mark ${base.name} inactive?`}
          body={`POS login ${base.posLogin.cashierCode} is disabled and ${firstName(base.name)} is signed out of every counter. Making them active again does not turn the login back on.`}
          confirmLabel="Mark inactive"
          tone="danger"
          onConfirm={send}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      ) : null}
    </form>
  );
}
