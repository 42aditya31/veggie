import { type ReactElement, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';

import { useMeQuery } from '@/features/auth';
import { EmployeeDrawer, PayAdvanceModal } from '@/features/employees';
import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import { Button, ErrorState, Notice, SegmentedControl } from '@/shared/ui';

import type { ExpensesFilter } from '../api/keys';
import { useExpenseCategoriesQuery, useExpensesOverviewQuery } from '../api/queries';
import { AdvancesTab } from '../components/AdvancesTab';
import { ExpenseFormModal } from '../components/ExpenseFormModal';
import styles from '../components/Expenses.module.css';
import { ListTab } from '../components/ListTab';
import { OverviewTab } from '../components/OverviewTab';
import type { FormMode } from '../model/form';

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
  const expenseParam = params.get('expense');
  const payParam = params.get('pay');

  // All expenses filters (03 C.14): month (default this month), category, status, server search.
  const monthParam = params.get('month');
  const listMonth =
    monthParam === 'all' || (monthParam !== null && /^\d{4}-\d{2}$/.test(monthParam))
      ? monthParam
      : currentMonth;
  const categoryParam = Number(params.get('category'));
  const statusParam = params.get('status');
  const urlQ = params.get('q') ?? '';
  const [searchText, setSearchText] = useState(urlQ);
  const q = useDebouncedValue(searchText.trim().slice(0, 80), 300);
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
  const listFilter: ExpensesFilter = {
    month: listMonth,
    ...(Number.isInteger(categoryParam) && categoryParam > 0 ? { categoryId: categoryParam } : {}),
    ...(statusParam === 'paid' || statusParam === 'unpaid' ? { status: statusParam } : {}),
    ...(urlQ === '' ? {} : { q: urlQ }),
  };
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

  // One form at a time: "Mark paid" (`pay`) wins over an open expense (03 C.14).
  let formMode: FormMode | null = null;
  if (can('expenses:write') || can('expenses:view')) {
    if (payParam !== null && can('expenses:write')) formMode = { kind: 'pay', code: payParam };
    else if (expenseParam === 'new' && can('expenses:write')) formMode = { kind: 'new' };
    else if (expenseParam !== null && expenseParam !== 'new') {
      formMode = { kind: 'edit', code: expenseParam };
    }
  }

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
    body = (
      <ListTab
        filter={listFilter}
        categories={categories.data ?? []}
        today={today}
        canExport={can('expenses:export')}
        searchText={searchText}
        onSearch={setSearchText}
        onFilter={(patch) => {
          update(patch, true);
        }}
        rowHref={(row) => {
          const next = new URLSearchParams(params);
          next.delete('pay');
          next.delete('expense');
          if (row.source === 'payroll' && row.employeeCode !== null) {
            next.set('employee', row.employeeCode);
          } else {
            next.set('expense', row.code);
          }
          return `?${next.toString()}`;
        }}
      />
    );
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
      {formMode === null ? null : (
        <ExpenseFormModal
          key={formMode.kind === 'new' ? 'new' : `${formMode.kind}-${formMode.code}`}
          mode={formMode}
          categories={categories.data ?? []}
          today={today}
          canDelete={can('expenses:delete')}
          onClose={() => {
            update({ expense: null, pay: null }, true);
          }}
        />
      )}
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
