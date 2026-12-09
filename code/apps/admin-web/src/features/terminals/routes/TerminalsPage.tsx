import type { CashierRow, TerminalRow } from '@vp/admin-contracts';
import { type ReactElement, useState } from 'react';
import { useSearchParams } from 'react-router';

import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { useNow } from '@/shared/lib/use-now';
import {
  Button,
  ConfirmDialog,
  ErrorState,
  PinOnceDialog,
  SegmentedControl,
  Skeleton,
  StatCard,
  toastBus,
} from '@/shared/ui';

import {
  type TerminalAction,
  useAssignCashier,
  useResetCashierPin,
  useSetCashierActive,
  useTerminalAction,
} from '../api/mutations';
import { useCashiersQuery, useTerminalsQuery } from '../api/queries';
import { BillingHistory, type HistoryFilter } from '../components/BillingHistory';
import { CashiersTable } from '../components/CashiersTable';
import { CreateCashierModal } from '../components/CreateCashierModal';
import { LiveActivity } from '../components/LiveActivity';
import { PairDeviceDialog } from '../components/PairDeviceDialog';
import { TerminalCard } from '../components/TerminalCard';
import { TerminalFormModal } from '../components/TerminalFormModal';
import styles from '../components/Terminals.module.css';
import {
  assignConfirm,
  type Confirm,
  disableConfirm,
  kpiCards,
  lockConfirm,
  resetPinConfirm,
  signOutConfirm,
  unpairConfirm,
} from '../model/terminal-view';

type Tab = 'live' | 'cashiers' | 'history';
type Pending = Confirm & { run: () => void };
interface PinShown {
  title: string;
  pin: string;
  firstName: string;
}

/** A refused request the global handler leaves to the screen: show the server's message. */
function toastRefusal(error: unknown): void {
  if (
    isApiError(error) &&
    error.status < 500 &&
    !['NETWORK', 'UNAUTHENTICATED', 'FORBIDDEN'].includes(error.code)
  ) {
    toastBus.show({ tone: 'error', text: error.message });
  }
}

/**
 * `/terminals` "Cashiers & POS" (03 C.15). Both roles have every control (`pos_admin:manage`).
 * Every result shown comes from the server's answer; nothing is applied before it.
 */
export default function TerminalsPage(): ReactElement {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab');
  const tab: Tab = rawTab === 'cashiers' || rawTab === 'history' ? rawTab : 'live';
  const today = useBusinessDate();
  const terminals = useTerminalsQuery();
  const cashiers = useCashiersQuery();
  const now = useNow();
  const action = useTerminalAction();
  const assign = useAssignCashier();
  const setActive = useSetCashierActive();
  const resetPin = useResetCashierPin();
  const [pending, setPending] = useState<Pending | null>(null);
  const [pinShown, setPinShown] = useState<PinShown | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const setParam = (key: string, value: string | null) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: value === null },
    );
  };

  /** "Bills" on a card or a cashier's name: the Billing history for that counter or cashier. */
  const openHistory = (patch: { terminal?: string; cashier?: string }) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'history');
      next.delete('terminal');
      next.delete('cashier');
      next.delete('status');
      if (patch.terminal !== undefined) next.set('terminal', patch.terminal);
      if (patch.cashier !== undefined) next.set('cashier', patch.cashier);
      return next;
    });
  };

  const rawStatus = params.get('status');
  const historyFilter: HistoryFilter = {
    cashier: params.get('cashier') ?? '',
    terminal: params.get('terminal') ?? '',
    status:
      rawStatus === 'completed' || rawStatus === 'edited' || rawStatus === 'voided'
        ? rawStatus
        : '',
  };

  const runAction = (t: TerminalRow, act: TerminalAction, shortName: string | null) => {
    setBusy(t.code);
    action.mutate(
      { code: t.code, action: act },
      {
        onSuccess: (row) => {
          const text = {
            lock: `${row.name} locked · cashier signed out`,
            unlock: `${row.name} unlocked`,
            'sign-out': `${shortName ?? ''} signed out of ${row.name}`,
            unpair: `${row.name} unpaired`,
          }[act];
          toastBus.show({ tone: act === 'lock' || act === 'unlock' ? 'lock' : 'success', text });
        },
        onError: toastRefusal,
        onSettled: () => {
          setBusy(null);
        },
      },
    );
  };

  const runAssign = (t: TerminalRow, cashierCode: string | null) => {
    const chosen = cashiers.data?.items.find((c) => c.code === cashierCode);
    setBusy(t.code);
    assign.mutate(
      { code: t.code, cashierCode },
      {
        onSuccess: (row) => {
          toastBus.show({
            text:
              cashierCode === null
                ? `${row.name} cleared`
                : `${chosen?.shortName ?? cashierCode} assigned to ${row.name}`,
          });
        },
        onError: toastRefusal,
        onSettled: () => {
          setBusy(null);
        },
      },
    );
  };

  const withConfirm = (confirm: Confirm | null, run: () => void) => {
    if (confirm === null) run();
    else setPending({ ...confirm, run });
  };

  const showPin = (title: string, pin: string, name: string) => {
    setPinShown({ title, pin, firstName: name.split(' ')[0] ?? name });
  };

  const onToggle = (c: CashierRow, next: boolean) => {
    const run = () => {
      setBusy(c.code);
      setActive.mutate(
        { code: c.code, active: next },
        {
          onSuccess: (result) => {
            if (!next) {
              toastBus.show({
                tone: 'info',
                text: `${c.shortName} disabled · signed out of all counters`,
              });
              return;
            }
            toastBus.show({ tone: 'info', text: `${c.shortName} enabled` });
            // AB-OQ-19: enabling issues a new PIN, shown once (absent when already active).
            if ('pin' in result && result.pin !== undefined) {
              showPin(`New PIN for ${c.shortName}`, result.pin, c.name);
            }
          },
          onError: toastRefusal,
          onSettled: () => {
            setBusy(null);
          },
        },
      );
    };
    withConfirm(next ? null : disableConfirm(c), run);
  };

  const onResetPin = (c: CashierRow) => {
    withConfirm(resetPinConfirm(c), () => {
      setBusy(c.code);
      resetPin.mutate(c.code, {
        onSuccess: (result) => {
          showPin(`New PIN for ${c.shortName}`, result.pin, c.name);
        },
        onError: toastRefusal,
        onSettled: () => {
          setBusy(null);
        },
      });
    });
  };

  const loadError =
    terminals.isError && !terminals.data
      ? terminals
      : cashiers.isError && !cashiers.data
        ? cashiers
        : null;
  const terminalItems = terminals.data?.items ?? [];
  const cashierItems = cashiers.data?.items ?? [];
  const editing = terminalItems.find((t) => t.code === params.get('editTerminal'));
  const pairing = terminalItems.find((t) => t.code === params.get('pair'));

  let content: ReactElement;
  if (loadError !== null) {
    content = (
      <ErrorState
        onRetry={() => void loadError.refetch()}
        requestId={isApiError(loadError.error) ? loadError.error.requestId : null}
      />
    );
  } else if (terminals.data === undefined || cashiers.data === undefined) {
    content = <Skeleton width="100%" height={360} />;
  } else if (tab === 'live') {
    content = (
      <>
        <div className={styles.grid}>
          {terminalItems.map((t) => (
            <TerminalCard
              key={t.code}
              terminal={t}
              cashiers={cashierItems}
              now={now}
              busy={busy === t.code}
              actions={{
                onEdit: () => {
                  setParam('editTerminal', t.code);
                },
                onBills: () => {
                  openHistory({ terminal: t.code });
                },
                onSignOut: () => {
                  const short = t.signedIn?.shortName ?? '';
                  withConfirm(signOutConfirm(t, short), () => {
                    runAction(t, 'sign-out', short);
                  });
                },
                onAssign: (code) => {
                  withConfirm(assignConfirm(t, code, cashierItems), () => {
                    runAssign(t, code);
                  });
                },
                onLockToggle: () => {
                  if (t.locked) runAction(t, 'unlock', null);
                  else
                    withConfirm(lockConfirm(t), () => {
                      runAction(t, 'lock', null);
                    });
                },
                onPair: () => {
                  setParam('pair', t.code);
                },
                onUnpair: () => {
                  withConfirm(unpairConfirm(t), () => {
                    runAction(t, 'unpair', null);
                  });
                },
              }}
            />
          ))}
        </div>
        <LiveActivity now={now} />
      </>
    );
  } else if (tab === 'history') {
    content = (
      <BillingHistory
        today={today}
        cashiers={cashierItems}
        terminals={terminalItems}
        filter={historyFilter}
        onFilter={(patch) => {
          setParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              for (const [key, value] of Object.entries(patch)) {
                if (value === '') next.delete(key);
                else next.set(key, value);
              }
              return next;
            },
            { replace: true },
          );
        }}
      />
    );
  } else {
    content = (
      <CashiersTable
        cashiers={cashierItems}
        busyCode={busy}
        onResetPin={onResetPin}
        onToggle={onToggle}
        onHistory={(c) => {
          openHistory({ cashier: c.code });
        }}
      />
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.kpis}>
        {terminals.data !== undefined && cashiers.data !== undefined
          ? kpiCards(terminals.data.summary, cashiers.data.summary).map((k) => (
              <StatCard key={k.label} label={k.label} value={k.value} sub={k.sub} tone={k.tone} />
            ))
          : [0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={104} />)}
      </div>
      <div className={styles.toolbar}>
        <SegmentedControl<Tab>
          label="Cashiers & POS sections"
          width={420}
          value={tab}
          onChange={(value) => {
            setParam('tab', value === 'live' ? null : value);
          }}
          options={[
            { value: 'live', label: 'Live terminals', controls: 'terminals-panel' },
            { value: 'cashiers', label: 'Cashiers', controls: 'terminals-panel' },
            { value: 'history', label: 'Billing history', controls: 'terminals-panel' },
          ]}
        />
        <span className={styles.spacer} />
        {tab === 'live' ? (
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => {
              setParam('addTerminal', '1');
            }}
          >
            Add terminal
          </Button>
        ) : tab === 'cashiers' ? (
          <Button
            icon="plus"
            onClick={() => {
              setParam('createCashier', '1');
            }}
          >
            Create cashier
          </Button>
        ) : null}
      </div>
      <div id="terminals-panel">{content}</div>

      {params.get('addTerminal') === '1' ? (
        <TerminalFormModal
          mode={{
            kind: 'add',
            suggestedName: `Counter ${String(terminalItems.length + 1)}`,
          }}
          onClose={() => {
            setParam('addTerminal', null);
          }}
        />
      ) : null}
      {editing === undefined ? null : (
        <TerminalFormModal
          key={editing.code}
          mode={{ kind: 'edit', terminal: editing }}
          onClose={() => {
            setParam('editTerminal', null);
          }}
        />
      )}
      {pairing === undefined ? null : (
        <PairDeviceDialog
          terminal={pairing}
          onClose={() => {
            setParam('pair', null);
          }}
        />
      )}
      {params.get('createCashier') === '1' ? (
        <CreateCashierModal
          terminals={terminalItems}
          onClose={() => {
            setParam('createCashier', null);
          }}
          onCreated={(result) => {
            setParams((prev) => {
              const next = new URLSearchParams(prev);
              next.delete('createCashier');
              next.set('tab', 'cashiers');
              return next;
            });
            showPin(`Cashier ${result.cashier.code} created`, result.pin, result.cashier.name);
          }}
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
          title={pinShown.title}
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
