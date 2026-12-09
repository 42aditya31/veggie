import type { CreateManagerResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { useSettingsQuery } from '@/features/settings';
import { isApiError } from '@/shared/api';
import { useNow } from '@/shared/lib/use-now';
import { Button, ConfirmDialog, ErrorState, PinOnceDialog, Skeleton, toastBus } from '@/shared/ui';

import {
  useDeactivateManager,
  usePermissionMatrixQuery,
  useResetManagerPin,
  useStaffOverviewQuery,
} from '../api/staff';
import { AddManagerModal } from '../components/AddManagerModal';
import styles from '../components/Staff.module.css';
import { StaffCards } from '../components/StaffCards';
import { type Cell, counterRules, matrixRows } from '../model/permission-labels';
import { type Confirm, deactivateConfirm, resetPinConfirm } from '../model/staff-cards';

/**
 * `/staff` (03 C.16), Owner only: the staff cards (#82) with a manager's Reset PIN and Deactivate
 * login (#85, #86), the Add manager login modal and the permission matrix. Ruling: the "View the
 * panel as" preview is deferred for an owner decision (OD-01 may remove it).
 */
export default function StaffPage(): ReactElement | null {
  const me = useMeQuery().data;
  if (me === undefined) return null;
  if (!me.permissions.includes('staff:manage')) {
    return (
      <div className={styles.page}>
        <div className={styles.lockCard}>
          <span className={styles.lockIcon} aria-hidden="true">
            <Icon name="lock" />
          </span>
          <p className={styles.lockTitle}>No access for this role</p>
          <p className={styles.lockText}>Only the owner can manage back-office staff and roles.</p>
        </div>
      </div>
    );
  }
  return <StaffView />;
}

function CellView({ cell }: { cell: Cell }): ReactElement {
  if (cell === 'yes') {
    return (
      <span className={styles.yes}>
        <Icon name="check" />
        <span className="vp-visually-hidden">Yes</span>
      </span>
    );
  }
  if (cell === 'no') {
    return (
      <span className={styles.no}>
        <span aria-hidden="true">—</span>
        <span className="vp-visually-hidden">No</span>
      </span>
    );
  }
  return (
    <span className={styles.lockCell}>
      <Icon name="lock" />
      {cell === 'view' ? 'view' : 'PIN'}
    </span>
  );
}

function MatrixTable({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: [string, string, string];
  rows: { key: string; label: string; a: Cell; b: Cell }[];
}): ReactElement {
  const id = useId();
  return (
    <div>
      <h2 id={id} className={styles.tableTitle}>
        {title}
      </h2>
      <div role="table" aria-labelledby={id}>
        <div role="row" className={styles.headRow}>
          {columns.map((c) => (
            <span key={c} role="columnheader">
              {c}
            </span>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.key} role="row" className={styles.row}>
            <span role="cell">{r.label}</span>
            <span role="cell">
              <CellView cell={r.a} />
            </span>
            <span role="cell">
              <CellView cell={r.b} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StaffView(): ReactElement {
  const [params, setParams] = useSearchParams();
  const matrix = usePermissionMatrixQuery(true);
  const settings = useSettingsQuery();
  const overview = useStaffOverviewQuery(true);
  const resetPin = useResetManagerPin();
  const deactivate = useDeactivateManager();
  const now = useNow();
  const [pinShown, setPinShown] = useState<{ name: string; pin: string; reset?: boolean } | null>(
    null,
  );
  const [pending, setPending] = useState<(Confirm & { run: () => void }) | null>(null);

  const refused = (error: unknown) => {
    if (isApiError(error) && error.status < 500 && error.code !== 'NETWORK') {
      toastBus.show({ tone: 'error', text: error.message });
    }
  };
  const onReset = (id: number, name: string) => {
    setPending({
      ...resetPinConfirm(name),
      run: () => {
        resetPin.mutate(id, {
          onSuccess: (r) => {
            setPinShown({ name, pin: r.pin, reset: true });
          },
          onError: refused,
        });
      },
    });
  };
  const onDeactivate = (id: number, name: string) => {
    setPending({
      ...deactivateConfirm(name),
      run: () => {
        deactivate.mutate(id, {
          onSuccess: () => {
            toastBus.show({ text: `${name}'s login deactivated` });
          },
          onError: refused,
        });
      },
    });
  };

  let cards: ReactElement;
  if (overview.isError && !overview.data) {
    cards = (
      <ErrorState
        onRetry={() => void overview.refetch()}
        requestId={isApiError(overview.error) ? overview.error.requestId : null}
      />
    );
  } else if (!overview.data) {
    cards = <Skeleton width="100%" height={200} />;
  } else {
    cards = (
      <StaffCards
        overview={overview.data}
        now={now}
        onReset={onReset}
        onDeactivate={onDeactivate}
      />
    );
  }

  const setAdd = (open: boolean) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (open) next.set('addManager', '1');
        else next.delete('addManager');
        return next;
      },
      { replace: !open },
    );
  };

  const onCreated = (result: CreateManagerResponse) => {
    setAdd(false);
    setPinShown({ name: result.user.name, pin: result.pin });
  };

  let body: ReactElement;
  if (matrix.isError && !matrix.data) {
    body = (
      <ErrorState
        onRetry={() => void matrix.refetch()}
        requestId={isApiError(matrix.error) ? matrix.error.requestId : null}
      />
    );
  } else if (!matrix.data) {
    body = <Skeleton width="100%" height={420} />;
  } else {
    body = (
      <div className={styles.card}>
        <MatrixTable
          title="Back office"
          columns={['Permission', 'Owner', 'Manager']}
          rows={matrixRows(matrix.data.permissions).map((r) => ({
            key: r.key,
            label: r.label,
            a: r.owner,
            b: r.manager,
          }))}
        />
        {settings.isError && !settings.data ? (
          <ErrorState
            onRetry={() => void settings.refetch()}
            requestId={isApiError(settings.error) ? settings.error.requestId : null}
          />
        ) : settings.data ? (
          <MatrixTable
            title="At the counter"
            columns={['Rule', 'Cashier', 'Manager']}
            rows={counterRules(settings.data.editLimitPaise).map((r) => ({
              key: r.label,
              label: r.label,
              a: r.cashier,
              b: r.manager,
            }))}
          />
        ) : (
          <Skeleton width="100%" height={240} />
        )}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <Button
          icon="plus"
          onClick={() => {
            setAdd(true);
          }}
        >
          Add staff
        </Button>
      </div>
      {cards}
      {body}
      {params.get('addManager') === '1' ? (
        <AddManagerModal
          onClose={() => {
            setAdd(false);
          }}
          onCreated={onCreated}
        />
      ) : null}
      {pending === null ? null : (
        <ConfirmDialog
          title={pending.title}
          body={pending.body}
          confirmLabel={pending.confirmLabel}
          tone={pending.tone}
          onCancel={() => {
            setPending(null);
          }}
          onConfirm={() => {
            const run = pending.run;
            setPending(null);
            run();
          }}
        />
      )}
      {pinShown === null ? null : (
        <PinOnceDialog
          title={
            pinShown.reset === true
              ? `New back-office PIN for ${pinShown.name}`
              : `Back-office PIN for ${pinShown.name}`
          }
          pin={pinShown.pin}
          firstName={pinShown.name.split(' ')[0] ?? pinShown.name}
          backOffice
          onDone={() => {
            setPinShown(null);
          }}
        />
      )}
    </div>
  );
}
