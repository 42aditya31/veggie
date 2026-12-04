import type { CreateManagerResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { useSettingsQuery } from '@/features/settings';
import { isApiError } from '@/shared/api';
import { Button, ErrorState, PinOnceDialog, Skeleton } from '@/shared/ui';

import { usePermissionMatrixQuery } from '../api/staff';
import { AddManagerModal } from '../components/AddManagerModal';
import styles from '../components/Staff.module.css';
import { type Cell, counterRules, matrixRows } from '../model/permission-labels';

/**
 * `/staff` (03 C.16), Owner only. Rulings: the staff cards need #82, which the backend does not
 * offer yet (no contract — README readiness table), so they are not rendered; the "View the panel
 * as" preview is deferred for an owner decision (OD-01 may remove it).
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
  const [pinShown, setPinShown] = useState<{ name: string; pin: string } | null>(null);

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
      {body}
      {params.get('addManager') === '1' ? (
        <AddManagerModal
          onClose={() => {
            setAdd(false);
          }}
          onCreated={onCreated}
        />
      ) : null}
      {pinShown === null ? null : (
        <PinOnceDialog
          title={`Back-office PIN for ${pinShown.name}`}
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
