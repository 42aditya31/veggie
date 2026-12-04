import { type ReactElement } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';

import { useMeQuery } from '@/features/auth';
import { EmployeeDrawer, PayAdvanceModal } from '@/features/employees';
import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { Button, ErrorState, Notice, SegmentedControl } from '@/shared/ui';

import { useExpenseCategoriesQuery, useExpensesOverviewQuery } from '../api/queries';
import { AdvancesTab } from '../components/AdvancesTab';
import styles from '../components/Expenses.module.css';
import { OverviewTab } from '../components/OverviewTab';

const Tab = z.enum(['overview', 'list', 'advances']).catch('overview');
type Tab = z.infer<typeof Tab>;

/** `/expenses?tab=&month=&category=&status=&q=&expense=&pay=&employee=&advance=` (03 C.14). */
export default function ExpensesPage(): ReactElement | null {
  const me = useMeQuery().data;
  if (me === undefined) return null;
  return <ExpensesView permissions={me.permissions} />;
}

function ExpensesView({ permissions }: { permissions: readonly string[] }): ReactElement {
  const [params, setParams] = useSearchParams();
  const today = useBusinessDate();
  const tab = Tab.parse(params.get('tab') ?? 'overview');
  const currentMonth = today.slice(0, 7);
  const overview = useExpensesOverviewQuery(currentMonth, tab === 'overview');
  const categories = useExpenseCategoriesQuery();
  const employeeCode = params.get('employee');
  const advance = params.get('advance');
  const can = (key: string) => permissions.includes(key);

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
  const setTab = (value: Tab) => {
    update({ tab: value === 'overview' ? null : value }, true);
  };

  let body: ReactElement;
  if (tab === 'advances') {
    body = (
      <AdvancesTab
        today={today}
        canChangeEmi={can('advances:change_emi')}
        onOpenEmployee={(code) => {
          update({ employee: code }, false);
        }}
      />
    );
  } else if (tab === 'list') {
    // The All expenses tab arrives with the expense form (milestone 7b).
    body = <p className={styles.empty}>All expenses</p>;
  } else if (overview.isError && !overview.data) {
    body = (
      <ErrorState
        onRetry={() => void overview.refetch()}
        requestId={isApiError(overview.error) ? overview.error.requestId : null}
      />
    );
  } else {
    body = (
      <>
        {overview.isRefetchError ? (
          <Notice tone="amber">Showing saved data. Couldn&apos;t refresh.</Notice>
        ) : null}
        <OverviewTab
          overview={overview.data}
          categories={categories.data ?? []}
          today={today}
          canEditBudgets={can('budgets:edit')}
          onMarkPaid={
            can('expenses:write')
              ? (code) => {
                  // One form at a time: paying a bill replaces any open expense.
                  update({ pay: code, expense: null }, false);
                }
              : undefined
          }
          onOpenAdvances={() => {
            setTab('advances');
          }}
          onSeeAll={() => {
            setTab('list');
          }}
          onOpenRow={(row) => {
            if (row.source === 'payroll' && row.employeeCode !== null) {
              update({ employee: row.employeeCode }, false);
            } else {
              update({ expense: row.code, pay: null }, false);
            }
          }}
        />
      </>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <SegmentedControl<Tab>
          label="Expenses sections"
          width={480}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'overview', label: 'Overview', controls: 'expenses-panel' },
            { value: 'list', label: 'All expenses', controls: 'expenses-panel' },
            { value: 'advances', label: 'Staff advances', controls: 'expenses-panel' },
          ]}
        />
        <span className={styles.spacer} />
        {can('advances:pay') ? (
          <Button
            variant="secondary"
            icon="wallet"
            onClick={() => {
              update({ advance: 'new' }, false);
            }}
          >
            Pay advance
          </Button>
        ) : null}
        {can('expenses:write') ? (
          <Button
            icon="plus"
            onClick={() => {
              update({ expense: 'new', pay: null }, false);
            }}
          >
            Add expense
          </Button>
        ) : null}
      </div>
      <div id="expenses-panel" role="tabpanel">
        {body}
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
      {advance !== null && can('advances:pay') ? (
        <PayAdvanceModal
          key={`advance-${advance}`}
          initialCode={advance === 'new' ? null : advance}
          onClose={() => {
            update({ advance: null }, true);
          }}
        />
      ) : null}
    </div>
  );
}
