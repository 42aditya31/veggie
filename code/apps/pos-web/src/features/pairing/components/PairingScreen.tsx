import { PAIRING_CODE_MESSAGE, PairingCode } from '@vp/pos-contracts';
import { useRef, useState } from 'react';

import { useKeyAction, useRuntime, useUiStore, playSound } from '@/features/shell';
import { isApiError, isNoAnswer } from '@/shared/api/api-error';
import { AuthBackdrop } from '@/shared/ui/AuthBackdrop';
import { MonogramTile } from '@/shared/ui/MonogramTile';
import { NoticePill } from '@/shared/ui/NoticePill';
import { PillButton } from '@/shared/ui/PillButton';

import { usePairDevice } from '../api/use-pair-device';
import { displayPairingCode, normalisePairingCode } from '../lib/pairing-code';
import styles from './PairingScreen.module.css';

/** "Pair this counter" (05 §C.1, OD-06): new, in the sign-in screen's visual language. */
export function PairingScreen() {
  const screen = useUiStore((s) => s.screen);
  const notice = screen.kind === 'pairing' ? screen.notice : null;
  const { connectivity } = useRuntime();
  const pair = usePairDevice();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const fail = (message: string) => {
    setError(message);
    setShake((n) => n + 1);
    playSound('bop');
    input.current?.select();
  };

  const submit = () => {
    if (pair.isPending) return;
    if (!PairingCode.safeParse(code).success) {
      fail(PAIRING_CODE_MESSAGE);
      return;
    }
    pair.mutate(code, {
      onError: (e) => {
        if (isNoAnswer(e)) connectivity.reportFailure();
        else fail(isApiError(e) ? e.message : PAIRING_CODE_MESSAGE);
      },
    });
  };

  useKeyAction('pair', submit);

  return (
    <AuthBackdrop>
      <div className={styles.card}>
        <div className={styles.header}>
          <MonogramTile size={48} />
          <span className={styles.titles}>
            <h1 className={styles.title}>Pair this counter</h1>
            <span className={styles.sub}>
              Type the code from the back office: Cashiers &amp; POS → this counter → Pair device.
            </span>
          </span>
        </div>
        {notice !== null && <NoticePill text={notice} />}
        <input
          ref={input}
          key={shake}
          className={[styles.field, error === null ? '' : styles.invalid].join(' ')}
          aria-label="Pairing code"
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : 'vp-pair-error'}
          placeholder="XXXX-XXXX"
          value={displayPairingCode(code)}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the only control on the screen
          autoFocus
          onChange={(e) => {
            setCode(normalisePairingCode(e.target.value));
            setError(null);
          }}
        />
        {error !== null && (
          <p id="vp-pair-error" className={styles.error} role="alert">
            {error}
          </p>
        )}
        <PillButton hint="Enter" busy={pair.isPending} onClick={submit}>
          Pair counter
        </PillButton>
      </div>
    </AuthBackdrop>
  );
}
