import type { AddEmployeeResponse } from '@vp/admin-contracts';
import { formatPayMonth } from '@vp/domain';
import { type ReactElement, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import {
  Button,
  ChipGroup,
  ConfirmDialog,
  ErrorState,
  PinOnceDialog,
  SearchPill,
  Skeleton,
  toastBus,
} from '@/shared/ui';

import type { EmployeesFilter } from '../api/keys';
import { useOpenPayPeriod } from '../api/mutations';
import { useEmployeesQuery, usePayPeriodsQuery } from '../api/queries';
import { AddEmployeeModal } from '../components/AddEmployeeModal';
import { EmployeeDrawer } from '../components/EmployeeDrawer';
import styles from '../components/Employees.module.css';
import { EmployeesKpis } from '../components/EmployeesKpis';
import { EmployeeTableRow } from '../components/EmployeesTable';
import { PayAdvanceModal } from '../components/PayAdvanceModal';
import { firstName } from '../model/forms';
import { canOpenMonth, nextPayMonth } from '../model/payroll';

const Status = z.enum(['paid', 'partial', 'pending']).optional().catch(undefined);
type Status = 'paid' | 'partial' | 'pending' | undefined;
const SEARCH_DEBOUNCE_MS = 300;
const MAX_Q = 80;

interface PinShown {
  title: string;
  sub: string;
  pin: string;
  firstName: string;
}

/** `/employees?status=&q=&employee=&add=&advance=` (03 C.13). */
export default function EmployeesPage(): ReactElement | null {
  const me = useMeQuery().data;
  if (me === undefined) return null;
  return <EmployeesView permissions={me.permissions} />;
}

function EmployeesView({ permissions }: { permissions: readonly string[] }): ReactElement {
  const [params, setParams] = useSearchParams();
  const today = useBusinessDate();
  const status: Status = Status.parse(params.get('status') ?? undefined);
  const urlQ = params.get('q') ?? '';
  const [searchText, setSearchText] = useState(urlQ);
  const q = useDebouncedValue(searchText.trim().slice(0, MAX_Q), SEARCH_DEBOUNCE_MS);
  const employeeCode = params.get('employee');
  const advance = params.get('advance');

  const canManage = permissions.includes('employees:manage');
  const canPayroll = permissions.includes('payroll:pay');
  const canPayAdvance = permissions.includes('advances:pay');

  const update = (patch: Record<string, string | null>, replace: boolean) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace },
    );
  };

  useEffect(() => {
    if (q === urlQ) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (q === '') next.delete('q');
        else next.set('q', q);
        return next;
      },
      { replace: true },
    );
  }, [q, urlQ, setParams]);

  const filter: EmployeesFilter = {
    ...(status === undefined ? {} : { payStatus: status }),
    ...(urlQ === '' ? {} : { q: urlQ }),
  };
  const list = useEmployeesQuery(filter);
  const periods = usePayPeriodsQuery(canPayroll);
  const openPeriod = useOpenPayPeriod();
  const summary = list.data?.summary;
  const payPeriod = summary?.payPeriod ?? null;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pinShown, setPinShown] = useState<PinShown | null>(null);

  const latest = periods.data?.items[0]?.month ?? null;
  // Only a month that has started can be opened (the backend refuses later ones).
  const candidate = periods.data ? nextPayMonth(latest, today) : null;
  const nextMonth = candidate !== null && canOpenMonth(candidate, today) ? candidate : null;
  const nextLabel = nextMonth === null ? null : formatPayMonth(nextMonth);

  const onOpenMonth = () => {
    if (nextMonth === null || nextLabel === null) return;
    void openPeriod.mutateAsync({ month: nextMonth }).then(
      () => {
        setConfirmOpen(false);
        toastBus.show({ text: `Pay month ${nextLabel} opened` });
      },
      (error: unknown) => {
        setConfirmOpen(false);
        if (
          isApiError(error) &&
          error.status < 500 &&
          !['NETWORK', 'FORBIDDEN'].includes(error.code)
        ) {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  const onAdded = (result: AddEmployeeResponse) => {
    update({ add: null }, true);
    const { employee, posLogin } = result;
    if (posLogin === null) {
      toastBus.show({ text: `${employee.name} added · ${employee.code}` });
      return;
    }
    setPinShown({
      title: `${employee.name} added · ${employee.code}`,
      sub: `POS login ${posLogin.cashierCode} · ${posLogin.role === 'manager' ? 'Manager' : 'Cashier'}`,
      pin: posLogin.pin,
      firstName: firstName(employee.name),
    });
  };

  const openButton =
    canPayroll && nextLabel !== null ? (
      <Button
        variant="ghost"
        onClick={() => {
          setConfirmOpen(true);
        }}
      >
        Open {nextLabel}
      </Button>
    ) : null;

  let body: ReactElement;
  if (list.isError && !list.data) {
    body = (
      <ErrorState
        onRetry={() => void list.refetch()}
        requestId={isApiError(list.error) ? list.error.requestId : null}
      />
    );
  } else if (!list.data) {
    body = (
      <>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={styles.skeletonRow} aria-hidden="true">
            <Skeleton width="40%" height={16} />
          </div>
        ))}
      </>
    );
  } else if (list.data.items.length === 0) {
    body = <p className={styles.empty}>No employees match.</p>;
  } else {
    body = (
      <>
        {list.data.items.map((row) => {
          const next = new URLSearchParams(params);
          next.set('employee', row.code);
          return (
            <EmployeeTableRow
              key={row.code}
              row={row}
              href={`?${next.toString()}`}
              dueOn={payPeriod?.dueOn ?? null}
              today={today}
            />
          );
        })}
      </>
    );
  }

  const counts = summary?.chipCounts;
  const prevLabel =
    payPeriod === null
      ? latest === null
        ? null
        : formatPayMonth(latest)
      : formatPayMonth(payPeriod.month);

  return (
    <div className={styles.page}>
      <EmployeesKpis summary={summary} />
      {summary !== undefined && payPeriod === null && nextLabel !== null ? (
        <div className={styles.notice} role="status">
          <span>No pay month is open. Open {nextLabel} to record salaries.</span>
          {openButton}
        </div>
      ) : null}
      <div className={styles.toolbar}>
        <SearchPill
          placeholder="Name, role, ID or mobile"
          value={searchText}
          onChange={setSearchText}
        />
        {payPeriod === null ? null : (
          <span className={styles.monthLabel}>{formatPayMonth(payPeriod.month)} salary</span>
        )}
        <ChipGroup<Status>
          label="Pay status"
          value={status}
          onChange={(value) => {
            update({ status: value ?? null }, true);
          }}
          options={[
            { value: undefined, label: 'All', ...(counts ? { count: counts.all } : {}) },
            { value: 'paid', label: 'Paid', ...(counts ? { count: counts.paid } : {}) },
            { value: 'partial', label: 'Partial', ...(counts ? { count: counts.partial } : {}) },
            { value: 'pending', label: 'Pending', ...(counts ? { count: counts.pending } : {}) },
          ]}
        />
        <span className={styles.spacer} />
        {payPeriod === null ? null : openButton}
        {canManage ? (
          <Button
            icon="plus"
            onClick={() => {
              update({ add: '1' }, false);
            }}
          >
            Add employee
          </Button>
        ) : null}
      </div>
      <div className={`${styles.tableCard} vp-thin`}>
        <div role="table" aria-label="Employees" className={styles.table}>
          <div role="row" className={styles.headRow}>
            <span role="columnheader">Employee</span>
            <span role="columnheader">Role</span>
            <span role="columnheader">Joined</span>
            <span role="columnheader">Monthly salary</span>
            <span role="columnheader">Contact</span>
            <span role="columnheader">
              {payPeriod === null ? 'Pay' : formatPayMonth(payPeriod.month)}
            </span>
          </div>
          {body}
        </div>
      </div>
      {employeeCode === null ? null : (
        <EmployeeDrawer
          key={`drawer-${employeeCode}`}
          code={employeeCode}
          permissions={permissions}
          onClose={() => {
            update({ employee: null }, true);
          }}
          onPayAdvance={(code) => {
            update({ advance: code }, false);
          }}
        />
      )}
      {advance !== null && canPayAdvance ? (
        <PayAdvanceModal
          key={`advance-${advance}`}
          initialCode={advance === 'new' ? null : advance}
          onClose={() => {
            update({ advance: null }, true);
          }}
        />
      ) : null}
      {params.get('add') === '1' && canManage ? (
        <AddEmployeeModal
          today={today}
          onClose={() => {
            update({ add: null }, true);
          }}
          onAdded={onAdded}
        />
      ) : null}
      {confirmOpen && nextLabel !== null ? (
        <ConfirmDialog
          title={`Open ${nextLabel} payroll?`}
          {...(prevLabel === null
            ? {}
            : {
                body: `${prevLabel} closes. Salary still unpaid for ${prevLabel} stays in history and is not carried over.`,
              })}
          confirmLabel={`Open ${nextLabel}`}
          tone="primary"
          busy={openPeriod.isPending}
          onConfirm={onOpenMonth}
          onCancel={() => {
            setConfirmOpen(false);
          }}
        />
      ) : null}
      {pinShown === null ? null : (
        <PinOnceDialog
          title={pinShown.title}
          sub={pinShown.sub}
          pin={pinShown.pin}
          firstName={pinShown.firstName}
          onDone={() => {
            setPinShown(null);
          }}
        />
      )}
    </div>
  );
}
