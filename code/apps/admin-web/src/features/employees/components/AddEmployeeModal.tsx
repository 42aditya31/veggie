import type { AddEmployeeResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { limitMobileDigits } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { Button, ChipGroup, DateField, Modal, TextField, Toggle } from '@/shared/ui';

import { useAddEmployee } from '../api/mutations';
import {
  acceptAmountText,
  type AddForm,
  DESIGNATIONS,
  hasPosRole,
  toAddRequest,
  validateAdd,
} from '../model/forms';
import styles from './Employees.module.css';

/** "Add employee" (03 C.13, Owner): validation after the first press; #44 answers once. */
export function AddEmployeeModal({
  today,
  onClose,
  onAdded,
}: {
  today: string;
  onClose: () => void;
  onAdded: (result: AddEmployeeResponse) => void;
}): ReactElement {
  const add = useAddEmployee();
  const [form, setForm] = useState<AddForm>({
    name: '',
    mobile: '',
    salary: '',
    joinedOn: today,
    shiftText: '9 AM – 6 PM',
    designation: 'cashier',
    createPosLogin: true,
  });
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const clientError = validateAdd(form);
  const shown = (attempted ? clientError : null) ?? serverError;

  const set = (patch: Partial<AddForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setServerError(null);
  };

  const onSubmit = () => {
    setAttempted(true);
    if (clientError !== null || add.isPending) return;
    void add.mutateAsync(toAddRequest(form)).then(onAdded, (error: unknown) => {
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
    <Modal title="Add employee" width={560} onClose={onClose}>
      <form
        className={styles.modalBody}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <p className={styles.modalSub}>
          An employee ID is created on save. Cashiers can get a POS login straight away.
        </p>
        <TextField
          label="Full name"
          placeholder="e.g. Imran Shaikh"
          maxLength={80}
          value={form.name}
          onChange={(event) => {
            set({ name: event.target.value });
          }}
        />
        <div className={styles.twoCols}>
          <TextField
            label="Mobile"
            placeholder="+91 98200 00000"
            inputMode="tel"
            maxLength={20}
            value={form.mobile}
            onChange={(event) => {
              set({ mobile: limitMobileDigits(event.target.value) });
            }}
          />
          <DateField
            label="Joining date"
            value={form.joinedOn}
            onChange={(joinedOn) => {
              set({ joinedOn });
            }}
          />
          <TextField
            label="Monthly salary (₹)"
            placeholder="12000"
            inputMode="decimal"
            autoComplete="off"
            value={form.salary}
            onChange={(event) => {
              const next = acceptAmountText(event.target.value);
              if (next !== null) set({ salary: next });
            }}
          />
          <TextField
            label="Shift"
            maxLength={40}
            value={form.shiftText}
            onChange={(event) => {
              set({ shiftText: event.target.value });
            }}
          />
        </div>
        <div className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>Role / designation</span>
          <ChipGroup
            label="Role / designation"
            value={form.designation}
            onChange={(designation) => {
              set({ designation });
            }}
            options={DESIGNATIONS}
          />
        </div>
        {hasPosRole(form.designation) ? (
          <div className={styles.fieldGroup}>
            <Toggle
              checked={form.createPosLogin}
              label="Create POS login"
              onChange={(createPosLogin) => {
                set({ createPosLogin });
              }}
            />
            <p className={styles.note}>New POS ID with a 4-digit PIN · can bill on any counter</p>
          </div>
        ) : null}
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
          <Button type="submit" size={44} loading={add.isPending}>
            Add employee
          </Button>
        </div>
      </form>
    </Modal>
  );
}
