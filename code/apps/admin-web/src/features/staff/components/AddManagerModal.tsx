import {
  CreateManagerRequest,
  MobileNumberInput,
  type CreateManagerResponse,
} from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { limitMobileDigits } from '@/features/auth';
import { useEmployeesQuery } from '@/features/employees';
import { isApiError } from '@/shared/api';
import { Button, ChipGroup, ErrorState, Modal, Skeleton, TextField } from '@/shared/ui';

import { useCreateManager } from '../api/staff';
import styles from './Staff.module.css';

const NOT_ON_STAFF = '';

/** "Add manager login" (03 C.16, OD-05): the PIN comes back once (#84). */
export function AddManagerModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (result: CreateManagerResponse) => void;
}): ReactElement {
  const employees = useEmployeesQuery({});
  const create = useCreateManager();
  const [employeeCode, setEmployeeCode] = useState(NOT_ON_STAFF);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const active = (employees.data?.items ?? []).filter((e) => e.status === 'active');
  let clientError: string | null = null;
  if (name.trim() === '') clientError = 'Enter the full name.';
  else if (!MobileNumberInput.safeParse(mobile).success)
    clientError = 'Enter a 10-digit mobile number.';
  const shown = (attempted ? clientError : null) ?? serverError;

  const onSubmit = () => {
    setAttempted(true);
    if (clientError !== null || create.isPending) return;
    const body = CreateManagerRequest.safeParse({
      name: name.trim(),
      mobile,
      ...(employeeCode === NOT_ON_STAFF ? {} : { employeeCode }),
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
    <Modal title="Add manager login" width={560} onClose={onClose}>
      <form
        className={styles.modalBody}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <p className={styles.sub}>
          Managers sign in to the back office with their mobile number and a 6-digit PIN. They
          can&apos;t see cost, profit or salaries.
        </p>
        <div className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>Link to employee (optional)</span>
          {employees.isError && !employees.data ? (
            <ErrorState
              onRetry={() => void employees.refetch()}
              requestId={isApiError(employees.error) ? employees.error.requestId : null}
            />
          ) : !employees.data ? (
            <Skeleton width="100%" height={32} />
          ) : (
            <ChipGroup
              label="Link to employee (optional)"
              value={employeeCode}
              onChange={(code) => {
                setEmployeeCode(code);
                setServerError(null);
                const picked = active.find((e) => e.code === code);
                if (picked) {
                  setName(picked.name);
                  setMobile(picked.mobile);
                }
              }}
              options={[
                { value: NOT_ON_STAFF, label: 'Not on staff list' },
                ...active.map((e) => ({
                  value: e.code,
                  label: `${e.name.split(' ')[0] ?? e.name} · ${e.code}`,
                })),
              ]}
            />
          )}
        </div>
        <TextField
          label="Full name"
          maxLength={80}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setServerError(null);
          }}
        />
        <TextField
          label="Mobile"
          affix="+91"
          inputMode="tel"
          maxLength={20}
          value={mobile}
          onChange={(event) => {
            setMobile(limitMobileDigits(event.target.value));
            setServerError(null);
          }}
        />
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
            Add manager login
          </Button>
        </div>
      </form>
    </Modal>
  );
}
