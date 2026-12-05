import { useQueryClient } from '@tanstack/react-query';
import {
  CreateExpenseRequest,
  ExpenseConflictDetails,
  MarkExpensePaidRequest,
  UpdateExpenseRequest,
  type ExpenseCategoriesResponse,
  type ExpenseDetail,
} from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useRef, useState } from 'react';

import { isApiError, useIdempotencyKey } from '@/shared/api';
import { parseAmountInput } from '@/shared/lib/format';
import {
  Button,
  ChipGroup,
  DateField,
  ErrorState,
  Modal,
  Skeleton,
  TextField,
  toastBus,
} from '@/shared/ui';

import {
  useCreateExpense,
  useDeleteExpense,
  useMarkExpensePaid,
  useUpdateExpense,
} from '../api/form-mutations';
import { expenseKeys } from '../api/keys';
import { useExpenseQuery } from '../api/list-queries';
import { useExpenseCategoriesQuery } from '../api/queries';
import {
  type ExpenseForm,
  type ExpenseMode,
  type FormMode,
  formFromExpense,
  newExpenseForm,
  saveLabel,
  type Segment,
  titleFor,
  toCreateRequest,
  toMarkPaidRequest,
  toUpdateRequest,
  validateExpense,
} from '../model/form';
import styles from './ExpenseForm.module.css';
import { PhotoField } from './PhotoField';

type Category = ExpenseCategoriesResponse['items'][number];

const SEGMENTS: readonly { value: Segment; label: string }[] = [
  { value: 'paid', label: 'Already paid' },
  { value: 'unpaid', label: 'Bill to pay later' },
];
const MODES: readonly { value: ExpenseMode; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank', label: 'Bank' },
  { value: 'card', label: 'Card' },
];
/** The second press must come within 4 s (03 C.14 [Decision]). */
const ARM_MS = 4_000;

interface ExpenseFormModalProps {
  mode: FormMode;
  categories: readonly Category[];
  today: string;
  canDelete: boolean;
  onClose: () => void;
}

/**
 * Expense form modal (03 C.14): new (paid / bill), edit (#59 + #61), pay (#62). Edit and pay load
 * the expense once when the modal opens; background refetches never reset what is typed.
 */
export function ExpenseFormModal(props: ExpenseFormModalProps): ReactElement {
  const { mode, categories, today } = props;
  const code = mode.kind === 'new' ? null : mode.code;
  const query = useExpenseQuery(code);
  const [openedAt] = useState(() => Date.now());
  const [loaded, setLoaded] = useState<{
    base: ExpenseDetail | undefined;
    form: ExpenseForm;
  } | null>(null);
  const categoriesQuery = useExpenseCategoriesQuery();
  const selectable = categories.filter((c) => !c.isPayroll);
  const first = selectable[0];
  // "Mark paid" opens an unpaid bill on "Already paid" with today's date (03 C.14 [Confirmed]);
  // the same after a 412 reset, so the bill is never paid on its old bill date.
  const formFor = (d: ExpenseDetail): ExpenseForm =>
    mode.kind === 'pay' && d.status === 'unpaid'
      ? { ...formFromExpense(d), segment: 'paid', date: today }
      : formFromExpense(d);

  if (loaded === null) {
    if (mode.kind === 'new' && first !== undefined) {
      setLoaded({ base: undefined, form: newExpenseForm(today, first.id) });
    } else if (code !== null && query.data !== undefined && query.dataUpdatedAt >= openedAt) {
      setLoaded({ base: query.data, form: formFor(query.data) });
    }
  }
  const failed = code === null ? categoriesQuery.isError && !categoriesQuery.data : query.isError;
  const retry = () => {
    void (code === null ? categoriesQuery.refetch() : query.refetch());
  };
  const failure = code === null ? categoriesQuery.error : query.error;

  // One Modal stays mounted from loading to the form (no remount, no lost focus); the form
  // reports its title (an unpaid bill switched to "Already paid" becomes "Pay bill · …").
  const [title, setTitle] = useState(() => titleFor(mode));
  return (
    <Modal title={title} width={600} onClose={props.onClose}>
      {loaded === null ? (
        failed ? (
          <ErrorState onRetry={retry} requestId={isApiError(failure) ? failure.requestId : null} />
        ) : (
          <Skeleton width="100%" height={360} />
        )
      ) : (
        <LoadedForm
          key={loaded.base?.version ?? 'new'}
          {...props}
          selectable={selectable}
          base={loaded.base}
          initial={loaded.form}
          onTitle={setTitle}
          onReset={(base) => {
            setLoaded({ base, form: formFor(base) });
          }}
        />
      )}
    </Modal>
  );
}

function LoadedForm({
  today,
  canDelete,
  onClose,
  selectable,
  base,
  initial,
  onTitle,
  onReset,
}: ExpenseFormModalProps & {
  selectable: readonly Category[];
  base: ExpenseDetail | undefined;
  initial: ExpenseForm;
  onTitle: (title: string) => void;
  onReset: (base: ExpenseDetail) => void;
}): ReactElement {
  const client = useQueryClient();
  const create = useCreateExpense();
  const update = useUpdateExpense();
  const markPaid = useMarkExpensePaid();
  const remove = useDeleteExpense();
  const idem = useIdempotencyKey();
  const [form, setForm] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [armed, setArmed] = useState(false);
  const disarm = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(disarm.current);
    },
    [],
  );

  // The stored status and the segment decide (03 C.14): an unpaid bill switched to "Already
  // paid" is paid; anything else on a stored expense is an edit.
  let kind: FormMode['kind'] = 'new';
  if (base !== undefined) {
    kind = base.status === 'unpaid' && form.segment === 'paid' ? 'pay' : 'edit';
  }
  const title =
    base === undefined
      ? titleFor({ kind: 'new' })
      : titleFor({ kind: kind === 'pay' ? 'pay' : 'edit', code: base.code });
  // A save or delete that settles after this form was closed must not close another one.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const close = () => {
    if (mounted.current) onClose();
  };
  useEffect(() => {
    onTitle(title);
  }, [title, onTitle]);
  const amountPaise = parseAmountInput(form.amount);
  const clientError = validateExpense(form);
  const shown = (attempted ? clientError : null) ?? serverError;
  const saving = create.isPending || update.isPending || markPaid.isPending;
  const categoryName = selectable.find((c) => c.id === form.categoryId)?.name ?? '';

  const set = (patch: Partial<ExpenseForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setServerError(null);
  };

  const onError = (error: unknown) => {
    if (!isApiError(error)) return;
    if (error.code === 'PRECONDITION_FAILED') {
      const details = ExpenseConflictDetails.safeParse(error.details);
      if (details.success) {
        client.setQueryData(expenseKeys.detail(details.data.current.code), details.data.current);
        onReset(details.data.current);
      }
      toastBus.show({ tone: 'info', text: 'Updated elsewhere. Showing the latest.' });
    } else if (error.code === 'NOT_FOUND') {
      toastBus.show({ tone: 'error', text: error.message });
      close();
    } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
      setServerError(error.message);
    }
  };

  const onSave = () => {
    setAttempted(true);
    if (clientError !== null || saving || uploading) return;
    if (base === undefined) {
      const body = CreateExpenseRequest.safeParse(toCreateRequest(form));
      if (!body.success) {
        setServerError(body.error.issues[0]?.message ?? '');
        return;
      }
      const what = form.segment === 'unpaid' ? 'Bill' : 'Expense';
      const amount = formatInr(body.data.amountPaise);
      void create.mutateAsync({ body: body.data, key: idem.keyFor(body.data) }).then(() => {
        idem.reset();
        toastBus.show({ text: `${what} ${amount} saved · ${categoryName}` });
        close();
      }, onError);
      return;
    }
    const version = base.version ?? 0;
    if (kind === 'pay') {
      const body = MarkExpensePaidRequest.safeParse(toMarkPaidRequest(form, base));
      if (!body.success) {
        setServerError(body.error.issues[0]?.message ?? '');
        return;
      }
      void markPaid
        .mutateAsync({ code: base.code, version, body: body.data, key: idem.keyFor(body.data) })
        .then((saved) => {
          idem.reset();
          toastBus.show({ text: `${saved.payee} marked paid · ${formatInr(saved.amountPaise)}` });
          close();
        }, onError);
      return;
    }
    const body = UpdateExpenseRequest.safeParse(toUpdateRequest(form, base));
    if (!body.success) {
      setServerError(body.error.issues[0]?.message ?? '');
      return;
    }
    if (Object.keys(body.data).length === 0) {
      close();
      return;
    }
    void update.mutateAsync({ code: base.code, version, body: body.data }).then(() => {
      toastBus.show({ text: `Expense ${base.code} updated` });
      close();
    }, onError);
  };

  const onDelete = () => {
    if (base === undefined || remove.isPending) return;
    if (!armed) {
      setArmed(true);
      clearTimeout(disarm.current);
      disarm.current = setTimeout(() => {
        setArmed(false);
      }, ARM_MS);
      return;
    }
    clearTimeout(disarm.current);
    void remove.mutateAsync({ code: base.code, version: base.version ?? 0 }).then(
      () => {
        toastBus.show({ tone: 'error', text: `Expense ${base.code} deleted` });
        close();
      },
      (error: unknown) => {
        setArmed(false);
        onError(error);
      },
    );
  };

  const paid = form.segment === 'paid';
  return (
    <form
      className={styles.body}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <ChipGroup
        label="Payment status"
        value={form.segment}
        onChange={(segment) => {
          set({
            segment,
            // Paying a stored bill uses today; going back restores its bill date.
            ...(base?.status === 'unpaid' ? { date: segment === 'paid' ? today : base.date } : {}),
          });
        }}
        options={SEGMENTS}
      />
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Category</span>
        <ChipGroup
          label="Category"
          value={form.categoryId}
          onChange={(categoryId) => {
            set({ categoryId });
          }}
          options={selectable.map((c) => ({ value: c.id, label: c.name }))}
        />
      </div>
      <TextField
        label="Paid to / what for"
        placeholder="e.g. Vashi APMC · vegetables"
        maxLength={120}
        value={form.payee}
        onChange={(event) => {
          set({ payee: event.target.value });
        }}
      />
      <div className={styles.grid2}>
        <TextField
          label="Amount"
          affix="₹"
          inputMode="decimal"
          autoComplete="off"
          value={form.amount}
          onChange={(event) => {
            const next = event.target.value.replace(/[₹,\s]/g, '');
            if (/^\d{0,8}(\.\d{0,2})?$/.test(next)) set({ amount: next });
          }}
        />
        <DateField
          label={paid ? 'Paid on' : 'Bill date'}
          value={form.date}
          onChange={(date) => {
            set({ date });
          }}
        />
      </div>
      {paid ? null : (
        <div className={styles.due}>
          <DateField
            label="Due date"
            value={form.dueOn}
            onChange={(dueOn) => {
              set({ dueOn });
            }}
          />
        </div>
      )}
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>{paid ? 'Paid by' : 'Will pay by'}</span>
        <ChipGroup
          label={paid ? 'Paid by' : 'Will pay by'}
          value={form.mode}
          onChange={(next) => {
            set({ mode: next });
          }}
          options={MODES}
        />
      </div>
      <div className={styles.grid2}>
        <TextField
          label="Bill / reference no. (optional)"
          placeholder="Invoice, slip or UPI ref"
          maxLength={80}
          value={form.reference}
          onChange={(event) => {
            set({ reference: event.target.value });
          }}
        />
        <TextField
          label="Note (optional)"
          maxLength={300}
          value={form.note}
          onChange={(event) => {
            set({ note: event.target.value });
          }}
        />
      </div>
      <PhotoField
        photo={form.photo}
        onChange={(photo) => {
          set({ photo });
        }}
        onUploading={setUploading}
      />
      {shown === null ? null : (
        <p className={styles.errorLine} role="alert">
          <Icon name="xCircle" />
          {shown}
        </p>
      )}
      <div className={styles.actions}>
        {canDelete && base?.source === 'manual' ? (
          <Button
            variant="dangerGhost"
            size={44}
            className={armed ? styles.armed : undefined}
            loading={remove.isPending}
            onClick={onDelete}
            onBlur={() => {
              setArmed(false);
            }}
          >
            {armed ? 'Tap again to delete' : 'Delete'}
          </Button>
        ) : null}
        <span className={styles.spacer} />
        <Button variant="secondary" size={44} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size={44} loading={saving} disabled={uploading}>
          {saveLabel(kind, form.segment, amountPaise)}
        </Button>
      </div>
    </form>
  );
}
