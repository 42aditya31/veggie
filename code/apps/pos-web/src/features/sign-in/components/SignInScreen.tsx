import type { SessionOptionsResponse } from '@vp/pos-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { Logo } from '@vp/ui-tokens/logo';
import { useState } from 'react';

import { useKeyAction, useRuntime, playSound, useUiStore } from '@/features/shell';
import { isApiError, isNoAnswer } from '@/shared/api/api-error';
import { initials } from '@/shared/lib/format';
import { NoticePill } from '@/shared/ui/NoticePill';
import { PillButton } from '@/shared/ui/PillButton';

import { useSessionOptions } from '../api/use-session-options';
import { useSignIn } from '../api/use-sign-in';
import { signInError } from '../lib/sign-in-validation';
import { useSessionStore } from '../stores/session-store';
import { SignInMosaic } from './SignInMosaic';
import styles from './SignInScreen.module.css';

type Terminal = SessionOptionsResponse['terminals'][number];
type Cashier = SessionOptionsResponse['cashiers'][number];

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'] as const;

function statusText(t: Terminal): string {
  if (t.status === 'locked') return 'Locked';
  if (t.status === 'in_use')
    return t.inUseBy === null ? 'In use' : `In use · ${t.inUseBy.shortName}`;
  return 'Free';
}

/** "Sign in to a counter" (05 §C.2, POS v3 L176–190). */
export function SignInScreen() {
  const screen = useUiStore((s) => s.screen);
  const notice = screen.kind === 'signIn' ? screen.notice : null;
  const pairedCode = useSessionStore((s) => s.terminalCode);
  const { connectivity } = useRuntime();
  const options = useSessionOptions();
  const signIn = useSignIn();
  const [cashierCode, setCashierCode] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(0);

  const data = options.data;
  // The paired counter is always the selection (05 §C.2.2, 02 §6.2).
  const terminalCode = data?.pairedTerminalCode ?? pairedCode;
  const terminal = data?.terminals.find((t) => t.code === terminalCode) ?? null;
  const cashier = data?.cashiers.find((c) => c.code === cashierCode) ?? null;

  const fail = (message: string) => {
    playSound('bop');
    setError(message);
    setPin('');
    setShake((n) => n + 1);
  };

  const press = (key: (typeof KEYS)[number]) => {
    if (signIn.isPending) return;
    setError('');
    setPin((p) => (key === '⌫' ? p.slice(0, -1) : key === 'C' ? '' : (p + key).slice(0, 4)));
  };

  const submit = () => {
    if (signIn.isPending || data === undefined) return;
    const clientError = signInError({ terminal, cashierCode, pinLength: pin.length });
    if (clientError !== null || terminal === null || cashierCode === null) {
      fail(clientError ?? 'Pick a counter');
      return;
    }
    signIn.mutate(
      { terminalCode: terminal.code, cashierCode, pin },
      {
        onError: (e) => {
          if (isNoAnswer(e)) {
            setPin('');
            connectivity.reportFailure();
          } else fail(isApiError(e) ? e.message : 'Something went wrong. Try again.');
        },
      },
    );
  };

  useKeyAction('pinDigit', ({ digit }) => {
    if (digit >= '0' && digit <= '9') press(digit as (typeof KEYS)[number]);
  });
  useKeyAction('pinBackspace', () => {
    press('⌫');
  });
  useKeyAction('signIn', submit);

  const takeover =
    terminal !== null && terminal.inUseBy !== null && terminal.inUseBy.cashierCode !== cashierCode
      ? terminal.inUseBy
      : null;
  const label =
    terminal !== null && cashier !== null
      ? `Sign in as ${cashier.shortName} on ${terminal.name}`
      : 'Sign in';
  const isReady = terminal !== null && cashier !== null && pin.length === 4;

  const loadError = options.isError ? (
    <div className={styles.loadError} role="alert">
      <span>Something went wrong. Try again.</span>
      <button type="button" className={styles.retry} onClick={() => void options.refetch()}>
        Try again
      </button>
      {isApiError(options.error) && options.error.requestId !== null && (
        <span className={styles.details}>Request {options.error.requestId}</span>
      )}
    </div>
  ) : null;

  return (
    <div className={styles.screen}>
      <aside className={styles.panel}>
        <SignInMosaic />
        <div className={styles.logo}>
          <Logo variant="color" size={34} />
        </div>
        {!options.isError && (
          <div className={styles.counters}>
            {data === undefined
              ? [0, 1, 2].map((i) => <span key={i} className={styles.placeholder} />)
              : data.terminals.map((t) => (
                  <CounterCard key={t.code} terminal={t} selected={t.code === terminalCode} />
                ))}
            {takeover !== null && terminal !== null && (
              <span className={styles.note}>
                <span className={styles.noteIcon}>
                  <Icon name="alert" />
                </span>
                Signing in here ends {takeover.shortName}’s session on {terminal.name}.
              </span>
            )}
          </div>
        )}
      </aside>

      <section className={styles.main}>
        <div className={styles.header}>
          <span className={styles.titles}>
            <h1 className={styles.title}>Sign in to a counter</h1>
            <span className={styles.sub}>
              Each cashier bills under their own ID. Bills and edits are logged to it.
            </span>
          </span>
          {notice !== null && <NoticePill text={notice} />}
        </div>

        {loadError ??
          (data?.cashiers.length === 0 ? (
            <p className={styles.empty}>No cashiers yet. Add one in the back office.</p>
          ) : (
            <div className={styles.cashiers}>
              {data === undefined
                ? [0, 1, 2, 3].map((i) => <span key={i} className={styles.placeholderTile} />)
                : data.cashiers.map((c, i) => (
                    <CashierCard
                      key={c.code}
                      cashier={c}
                      mark={MARKS[i % MARKS.length] ?? 'markCircle'}
                      selected={c.code === cashierCode}
                      onPick={() => {
                        setCashierCode(c.code);
                        setPin('');
                        setError('');
                      }}
                    />
                  ))}
            </div>
          ))}
      </section>

      {!options.isError && (
        <section className={styles.sheet} aria-label="PIN">
          <div className={styles.who}>
            <span className={styles.whoAvatar} aria-hidden>
              {cashier === null ? '' : initials(cashier.name)}
            </span>
            <span className={styles.whoText}>
              <span className={styles.whoName}>
                {cashier === null ? 'Pick your name first' : cashier.shortName}
              </span>
              <span className={styles.whoMeta}>
                {cashier === null ? '' : `${cashier.code} · Enter your 4-digit PIN`}
              </span>
            </span>
          </div>

          <div
            key={shake}
            className={shake > 0 ? styles.dotsShake : styles.dots}
            role="img"
            aria-label={`PIN, ${String(pin.length)} of 4 digits`}
          >
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={i < pin.length ? styles.dotOn : styles.dotOff} />
            ))}
          </div>
          <span className={styles.error} role={error === '' ? undefined : 'alert'}>
            {error}
          </span>

          <div className={styles.keypad}>
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className={k === 'C' || k === '⌫' ? styles.keyEdit : styles.key}
                disabled={data === undefined || signIn.isPending}
                aria-label={k === 'C' ? 'Clear PIN' : k === '⌫' ? 'Delete last digit' : k}
                onClick={() => {
                  press(k);
                }}
              >
                {k === '⌫' ? <Icon name="backspace" /> : k}
              </button>
            ))}
          </div>
          <div className={styles.submit}>
            <PillButton hint="Enter" ready={isReady} busy={signIn.isPending} onClick={submit}>
              {label}
            </PillButton>
          </div>
        </section>
      )}
    </div>
  );
}

/** Corner shape on each cashier tile, cycled in list order. */
const MARKS = [
  'markCircle',
  'markLeaf',
  'markArch',
  'markLeafAlt',
  'markCircle',
  'markQuarter',
] as const;
type Mark = (typeof MARKS)[number];

function CounterCard({ terminal, selected }: { terminal: Terminal; selected: boolean }) {
  const dot =
    terminal.status === 'locked'
      ? styles.dotLocked
      : terminal.status === 'in_use'
        ? styles.dotInUse
        : styles.dotFree;
  return (
    <button
      type="button"
      className={[
        styles.counter,
        selected ? styles.counterSelected : '',
        terminal.status === 'locked' ? styles.counterLocked : '',
      ].join(' ')}
      aria-pressed={selected}
      // Only the device's own unlocked counter can be picked; others are read-only (PB-OQ-2).
      disabled={!terminal.selectable}
    >
      <span className={styles.counterName}>{terminal.name}</span>
      <span className={styles.counterCode}>{terminal.code}</span>
      <span className={styles.counterLocation}>{terminal.location}</span>
      <span className={styles.counterStatus}>
        <span className={dot} />
        {statusText(terminal)}
      </span>
    </button>
  );
}

function CashierCard({
  cashier,
  mark,
  selected,
  onPick,
}: {
  cashier: Cashier;
  mark: Mark;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      className={[styles.cashier, selected ? styles.cashierSelected : ''].join(' ')}
      aria-pressed={selected}
      onClick={onPick}
    >
      <span className={[styles.mark, styles[mark]].join(' ')} aria-hidden />
      <span
        className={cashier.role === 'manager' ? styles.avatarManager : styles.avatarCashier}
        aria-hidden
      >
        {initials(cashier.name)}
      </span>
      <span className={styles.cashierText}>
        <span className={styles.cashierName}>{cashier.shortName}</span>
        <span className={styles.cashierMeta}>
          {cashier.code} · {cashier.role === 'manager' ? 'Manager' : 'Cashier'}
        </span>
      </span>
    </button>
  );
}
