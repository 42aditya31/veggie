import type { PairingCodeResponse, TerminalRow } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useRef, useState } from 'react';

import { isApiError } from '@/shared/api';
import { Button, ErrorState, Modal, Spinner, toastBus } from '@/shared/ui';

import { useCreatePairingCode } from '../api/mutations';
import styles from './Terminals.module.css';

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * "Pair device" (03 C.15, OD-06). The code lives only in this dialog's state: never cached,
 * logged or put in the URL. "Device paired" shows when the terminal list (refreshed by SSE
 * `terminal_device.paired`) reports this counter paired.
 */
export function PairDeviceDialog({
  terminal,
  onClose,
}: {
  terminal: TerminalRow;
  onClose: () => void;
}): ReactElement {
  const pair = useCreatePairingCode();
  const [code, setCode] = useState<PairingCodeResponse | null>(null);
  const [failed, setFailed] = useState<{ message: string; requestId: string | null } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const asked = useRef(false);

  const request = () => {
    setFailed(null);
    setCode(null);
    pair.mutate(terminal.code, {
      onSuccess: setCode,
      onError: (error) => {
        setFailed(
          isApiError(error) && error.code === 'RATE_LIMITED'
            ? { message: 'Too many codes. Try again in a minute.', requestId: null }
            : { message: '', requestId: isApiError(error) ? error.requestId : null },
        );
      },
    });
  };

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    request();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  // The page re-renders while the dialog is open and passes a new onClose each time: keep the
  // latest one in a ref so the 2 s auto-close is scheduled once and the toast shows once.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const toasted = useRef(false);
  const paired = terminal.paired;
  useEffect(() => {
    if (!paired || code === null) return undefined;
    if (!toasted.current) {
      toasted.current = true;
      toastBus.show({ text: `${terminal.name} paired` });
    }
    const timer = setTimeout(() => {
      closeRef.current();
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [paired, code, terminal.name]);

  const left = code === null ? 0 : new Date(code.expiresAt).getTime() - now;
  let body: ReactElement;
  if (failed !== null) {
    body =
      failed.message === '' ? (
        <ErrorState onRetry={request} requestId={failed.requestId} />
      ) : (
        <p className={styles.sub}>{failed.message}</p>
      );
  } else if (code === null) {
    body = <Spinner />;
  } else if (paired) {
    body = (
      <p className={styles.paired}>
        <Icon name="checkCircle" />
        Device paired
      </p>
    );
  } else if (left <= 0) {
    body = (
      <>
        <p className={styles.sub}>This code expired.</p>
        <Button variant="secondary" size={44} onClick={request}>
          Get a new code
        </Button>
      </>
    );
  } else {
    body = (
      <>
        <span className={styles.pairCode}>{code.code}</span>
        <ol className={styles.pairSteps}>
          <li>1. On the counter PC or tablet, open the POS.</li>
          <li>2. Type this code on the pairing screen.</li>
        </ol>
        <span className={styles.muted}>Code expires in {mmss(left)}</span>
      </>
    );
  }

  return (
    <Modal title={`Pair a device to ${terminal.name}`} width={480} onClose={onClose}>
      <div className={styles.pairBody}>
        {body}
        <div className={styles.actions}>
          <Button size={44} onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}
