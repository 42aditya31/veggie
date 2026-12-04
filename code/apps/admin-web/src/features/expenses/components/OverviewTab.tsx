import type { ExpenseCategoriesResponse, ExpensesOverviewResponse } from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';
import { chart } from '@vp/ui-tokens';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useId, useState } from 'react';

import { isApiError } from '@/shared/api';
import { parseAmountInput } from '@/shared/lib/format';
import {
  Avatar,
  Button,
  Skeleton,
  StackedBarChart,
  StatCard,
  TextField,
  toastBus,
} from '@/shared/ui';

import { useSaveBudgets } from '../api/mutations';
import { useBudgetsQuery } from '../api/queries';
import {
  advanceLine,
  billsSub,
  budgetRow,
  budgetSub,
  MODE_LABEL,
  monthLabel,
  spentSub,
} from '../model/texts';
import styles from './Expenses.module.css';
import { swatchColor } from './swatch';

type Overview = ExpensesOverviewResponse;
type Category = ExpenseCategoriesResponse['items'][number];
type Named = ReadonlyMap<number, { name: string; color: string }>;

interface OverviewTabProps {
  overview: Overview | undefined;
  categories: readonly Category[];
  today: string;
  canEditBudgets: boolean;
  /** Absent without `expenses:write`: the "Mark paid" buttons are hidden. */
  onMarkPaid: ((code: string) => void) | undefined;
  onOpenAdvances: () => void;
  onSeeAll: () => void;
  onOpenRow: (row: Overview['recent'][number]) => void;
}

/** Overview tab (03 C.14, #55 + #66). */
export function OverviewTab(props: OverviewTabProps): ReactElement {
  const { overview, categories } = props;
  if (overview === undefined) {
    return (
      <div className={styles.column} aria-hidden="true">
        <div className={styles.kpis}>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} width="100%" height={104} />
          ))}
        </div>
        <Skeleton width="100%" height={320} />
      </div>
    );
  }
  // Names and colours: the overview's own budget rows cover every category (so a failed #54 never
  // breaks a row); #54 fills in anything else.
  const names = new Map<number, { name: string; color: string }>(
    categories.map((c) => [c.id, { name: c.name, color: c.color }]),
  );
  for (const row of overview.budget.rows)
    names.set(row.categoryId, { name: row.name, color: row.color });
  const { kpis } = overview;
  const month = monthLabel(overview.month);

  return (
    <div className={styles.column}>
      <div className={styles.kpis}>
        <StatCard
          label={`Spent · ${month}`}
          value={formatInr(kpis.spentPaise)}
          sub={spentSub(kpis, overview.month, props.today)}
        />
        <StatCard
          label="Stock purchases"
          value={formatInr(kpis.stockPurchasesPaise)}
          sub={`${String(kpis.stockPurchasesSharePct)}% of spending · mandi & suppliers`}
        />
        <StatCard
          label="Bills to pay"
          value={formatInr(kpis.billsToPay.totalPaise)}
          sub={billsSub(kpis.billsToPay)}
          tone={kpis.billsToPay.totalPaise > 0 ? 'danger' : 'success'}
        />
        <StatCard
          label="Advances outstanding"
          value={formatInr(kpis.advancesOutstanding.totalPaise)}
          sub={`${String(kpis.advancesOutstanding.staffCount)} staff · recovered from salary`}
          tone="amber"
        />
      </div>
      <div className={styles.grid2}>
        <div className={styles.column}>
          <BudgetCard overview={overview} month={month} canEdit={props.canEditBudgets} />
          <ChartCard overview={overview} />
        </div>
        <div className={styles.column}>
          <BillsCard overview={overview} names={names} onMarkPaid={props.onMarkPaid} />
          <AdvancesCard overview={overview} onOpen={props.onOpenAdvances} />
          <RecentCard
            overview={overview}
            names={names}
            onSeeAll={props.onSeeAll}
            onOpenRow={props.onOpenRow}
          />
        </div>
      </div>
    </div>
  );
}

function Card({
  title,
  head,
  children,
}: {
  title: string;
  head?: ReactElement | null;
  children: ReactElement | ReactElement[];
}): ReactElement {
  const id = useId();
  return (
    <section className={styles.card} aria-labelledby={id}>
      <div className={styles.cardHead}>
        <h2 id={id} className={styles.cardTitle}>
          {title}
        </h2>
        {head}
      </div>
      {children}
    </section>
  );
}

function BudgetCard({
  overview,
  month,
  canEdit,
}: {
  overview: Overview;
  month: string;
  canEdit: boolean;
}): ReactElement {
  const budgets = useBudgetsQuery();
  const save = useSaveBudgets();
  const [draft, setDraft] = useState<Record<number, string> | null>(null);
  // The editable set comes with the overview itself (never an empty list while #54 loads).
  const editable = overview.budget.rows
    .filter((r) => r.status !== 'recovered_from_salary')
    .map((r) => ({ id: r.categoryId }));
  const stored = new Map(budgets.data?.items.map((b) => [b.categoryId, b.monthlyBudgetPaise]));

  const startEdit = () => {
    setDraft(
      Object.fromEntries(
        editable.map((c) => {
          const paise = stored.get(c.id) ?? 0;
          return [c.id, paise > 0 ? String(Math.round(paise / 100)) : ''];
        }),
      ),
    );
  };

  const onSave = () => {
    if (draft === null || save.isPending) return;
    // Every editable category: max(0, round(rupees)); blank → 0 = "no budget" (03 C.14).
    const items = editable.map((c) => {
      const paise = parseAmountInput(draft[c.id] ?? '');
      return {
        categoryId: c.id,
        monthlyBudgetPaise: paise === null ? 0 : Math.round(paise / 100) * 100,
      };
    });
    void save.mutateAsync({ items }).then(
      () => {
        setDraft(null);
        toastBus.show({ text: 'Monthly budgets saved' });
      },
      (error: unknown) => {
        if (isApiError(error) && error.status < 500 && error.code !== 'NETWORK') {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  return (
    <Card
      title={`Spending vs budget · ${month}`}
      head={
        canEdit && draft === null ? (
          <Button variant="ghost" size={32} onClick={startEdit} disabled={!budgets.data}>
            Edit budgets
          </Button>
        ) : null
      }
    >
      <p className={styles.cardSub}>{budgetSub(overview.budget)}</p>
      <div className={styles.rows}>
        {overview.budget.rows.map((row) => {
          const state = budgetRow(row, overview.kpis.spentPaise);
          const editing = draft !== null && row.status !== 'recovered_from_salary';
          return (
            <div key={row.categoryId} className={styles.budgetRow}>
              <span className={styles.swatch} style={{ background: swatchColor(row.color) }} />
              <span className={styles.rowName}>{row.name}</span>
              <span className={styles.rowAmount}>{formatInr(row.spentPaise)}</span>
              {editing ? (
                <div className={styles.budgetField}>
                  <TextField
                    label={`Budget for ${row.name}`}
                    hideLabel
                    affix="₹"
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft[row.categoryId] ?? ''}
                    onChange={(event) => {
                      // Rupees with ≤ 2 decimals, at most ₹1,00,00,000 (the contract cap).
                      const next = event.target.value.replace(/[₹,\s]/g, '');
                      if (!/^\d{0,8}(\.\d{0,2})?$/.test(next)) return;
                      setDraft({ ...draft, [row.categoryId]: next });
                    }}
                  />
                </div>
              ) : (
                <>
                  <span
                    className={`${styles.rowStatus} ${state.danger ? (styles.danger ?? '') : ''}`}
                  >
                    {state.text}
                  </span>
                  <span className={styles.track}>
                    <span
                      className={`${styles.bar} ${state.danger ? (styles.barDanger ?? '') : ''}`}
                      style={{ width: `${String(state.barPct)}%` }}
                    />
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>
      {draft === null ? (
        <></>
      ) : (
        <div className={styles.actions}>
          <Button
            variant="secondary"
            onClick={() => {
              setDraft(null);
            }}
          >
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={onSave}>
            Save budgets
          </Button>
        </div>
      )}
    </Card>
  );
}

function BillsCard({
  overview,
  names,
  onMarkPaid,
}: {
  overview: Overview;
  names: Named;
  /** Absent without `expenses:write`: the "Mark paid" buttons are hidden. */
  onMarkPaid: ((code: string) => void) | undefined;
}): ReactElement {
  const total = overview.kpis.billsToPay.totalPaise;
  return (
    <Card
      title="Bills to pay"
      head={
        <span
          className={`${styles.headValue} ${total > 0 ? (styles.danger ?? '') : (styles.success ?? '')}`}
        >
          {total > 0 ? `${formatInr(total)} pending` : 'all paid'}
        </span>
      }
    >
      {overview.billsToPay.length === 0 ? (
        <p className={styles.empty}>Nothing due. Add a bill as “to pay later” to track it here.</p>
      ) : (
        <div className={styles.rows}>
          {overview.billsToPay.map((bill) => {
            const category = names.get(bill.categoryId);
            return (
              <div key={bill.code} className={styles.listRow}>
                <span
                  className={styles.swatch}
                  style={{ background: swatchColor(category?.color) }}
                />
                <span className={styles.listMain}>
                  <span className={styles.rowName}>{bill.payee}</span>
                  <span className={styles.listSub}>
                    <span className={bill.overdue ? styles.danger : styles.amber}>
                      {bill.overdue
                        ? `Overdue since ${formatDate(bill.dueOn)}`
                        : `Due ${formatDate(bill.dueOn)}`}
                    </span>
                    {category === undefined ? '' : ` · ${category.name}`}
                  </span>
                </span>
                <span className={styles.rowAmount}>{formatInr(bill.amountPaise)}</span>
                {onMarkPaid === undefined ? null : (
                  <Button
                    variant="tonal"
                    size={32}
                    onClick={() => {
                      onMarkPaid(bill.code);
                    }}
                  >
                    Mark paid
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function AdvancesCard({
  overview,
  onOpen,
}: {
  overview: Overview;
  onOpen: () => void;
}): ReactElement {
  return (
    <Card
      title="Running advances"
      head={
        <Button variant="ghost" size={32} onClick={onOpen}>
          Open
        </Button>
      }
    >
      {overview.runningAdvances.length === 0 ? (
        <p className={styles.empty}>
          No advances running. Pay one from the button above when a staff member asks.
        </p>
      ) : (
        <div className={styles.rows}>
          {overview.runningAdvances.map((a) => (
            <button key={a.employeeCode} type="button" className={styles.listRow} onClick={onOpen}>
              <Avatar name={a.name} />
              <span className={styles.listMain}>
                <span className={styles.rowName}>{a.name}</span>
                <span className={styles.listSub}>{advanceLine(a)}</span>
              </span>
              <span className={`${styles.rowAmount} ${styles.amber ?? ''}`}>
                {formatInr(a.balancePaise)}
              </span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

const GROUPS = [
  { key: 'stockPurchases', name: 'Stock purchases', color: chart.cash },
  { key: 'staff', name: 'Staff', color: chart.forest },
  { key: 'rentUtilities', name: 'Rent & utilities', color: chart.upi },
  { key: 'runningCosts', name: 'Running costs', color: chart.amber },
] as const;

function ChartCard({ overview }: { overview: Overview }): ReactElement {
  const months = overview.lastThreeMonths;
  const columns = months.map((m, i) => ({
    label: i === months.length - 1 ? `${monthLabel(m.month)} · to date` : monthLabel(m.month),
    total: formatInr(m.totalPaise),
    segments: GROUPS.map((g) => ({ name: g.name, value: m.byGroup[g.key], color: g.color })),
  }));
  const highest = months.reduce<(typeof months)[number] | undefined>(
    (best, m) => (best === undefined || m.totalPaise > best.totalPaise ? m : best),
    undefined,
  );
  const summary =
    highest === undefined
      ? 'Spending in the last 3 months'
      : `Spending in the last 3 months, highest ${monthLabel(highest.month)} ${formatInr(highest.totalPaise)}`;
  return (
    <Card title="Last 3 months">
      <StackedBarChart summary={summary} columns={columns} height={230} format={formatInr} />
      <div className={styles.legend} aria-hidden="true">
        {GROUPS.map((g) => (
          <span key={g.key} className={styles.legendItem}>
            <span className={styles.swatch} style={{ background: g.color }} />
            {g.name}
          </span>
        ))}
      </div>
    </Card>
  );
}

function RecentCard({
  overview,
  names,
  onSeeAll,
  onOpenRow,
}: {
  overview: Overview;
  names: Named;
  onSeeAll: () => void;
  onOpenRow: (row: Overview['recent'][number]) => void;
}): ReactElement {
  return (
    <Card
      title="Recent expenses"
      head={
        <Button variant="ghost" size={32} onClick={onSeeAll}>
          See all
        </Button>
      }
    >
      <div className={styles.rows}>
        {overview.recent.map((row) => {
          const category = names.get(row.categoryId);
          return (
            <button
              key={row.code}
              type="button"
              className={styles.listRow}
              onClick={() => {
                onOpenRow(row);
              }}
            >
              <span
                className={styles.swatch}
                style={{ background: swatchColor(category?.color) }}
              />
              <span className={styles.listMain}>
                <span className={styles.rowName}>{row.payee}</span>
                <span className={styles.listSub}>
                  {formatDate(row.date)} · {category?.name ?? ''} · {MODE_LABEL[row.mode]}
                </span>
              </span>
              {row.hasPhoto ? (
                <span className={styles.camera} title="Bill photo attached">
                  <Icon name="camera" />
                </span>
              ) : null}
              <span className={styles.rowAmount}>{formatInr(row.amountPaise)}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
