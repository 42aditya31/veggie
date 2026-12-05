import { ChangeOwnerApprovalPinRequest, LockedDetails } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useRef, useState } from 'react';

import { lockedUntilLabel } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { Button, Modal, PinBoxes, toastBus } from '@/shared/ui';

import { useChangeApprovalPin } from '../api/settings';
import styles from './Settings.module.css';

/**
 * "Change owner approval PIN" (03 C.17, OD-36): PINs live in this modal's state only and are
 * gone when it closes.
 */
export function ApprovalPinModal({ onClose }: { onClose: () => void }): ReactElement {
  const change = useChangeApprovalPin();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState<{ field: 'current' | 'new' | 'line'; text: string } | null>(
    null,
  );
  const [shake, setShake] = useState(0);
  const currentRef = useRef<HTMLInputElement>(null);

  const onSubmit = () => {
    if (change.isPending) return;
    const body = ChangeOwnerApprovalPinRequest.safeParse({ currentPin, newPin });
    if (!body.success) {
      const issue = body.error.issues[0];
      setError({
        field: issue?.path[0] === 'newPin' ? 'new' : 'current',
        text: issue?.message ?? '',
      });
      return;
    }
    void change.mutateAsync(body.data).then(
      () => {
        toastBus.show({ text: 'Approval PIN changed' });
        onClose();
      },
      (e: unknown) => {
        if (!isApiError(e)) return;
        if (e.code === 'WRONG_PIN') {
          setCurrentPin('');
          setShake((n) => n + 1);
          setError({ field: 'current', text: 'Wrong PIN. Try again.' });
          currentRef.current?.focus();
        } else if (e.code === 'DUPLICATE_CASHIER_PIN') {
          setNewPin('');
          setError({ field: 'new', text: 'Pick a different PIN. Another cashier uses it.' });
        } else if (e.code === 'LOCKED') {
          // D.4: the server message plus when to try again.
          const details = LockedDetails.safeParse(e.details);
          setError({
            field: 'line',
            text: details.success
              ? `${e.message} ${lockedUntilLabel(details.data.until)}`
              : e.message,
          });
        } else if (e.code === 'RATE_LIMITED') {
          setError({ field: 'line', text: 'Too many tries. Wait a minute and try again.' });
        } else if (e.status < 500 && e.code !== 'NETWORK' && e.code !== 'FORBIDDEN') {
          setError({ field: 'line', text: e.message });
        }
      },
    );
  };

  return (
    <Modal title="Change owner approval PIN" width={480} onClose={onClose}>
      <form
        className={styles.modalBody}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <p className={styles.sub}>
          Used at the counter to approve bill edits. It must be different from every cashier&apos;s
          PIN.
        </p>
        <span className={styles.fieldLabel} aria-hidden="true">
          Your back-office PIN
        </span>
        <PinBoxes
          ref={currentRef}
          label="Your back-office PIN"
          length={6}
          value={currentPin}
          shakeKey={shake}
          error={error?.field === 'current'}
          onChange={(value) => {
            setCurrentPin(value);
            setError(null);
          }}
        />
        <span className={styles.fieldLabel} aria-hidden="true">
          New approval PIN
        </span>
        <PinBoxes
          label="New approval PIN"
          length={4}
          value={newPin}
          error={error?.field === 'new'}
          onChange={(value) => {
            setNewPin(value);
            setError(null);
          }}
        />
        <p className={styles.helper}>Wrong tries count towards the sign-in lock.</p>
        {error === null ? null : (
          <p className={styles.errorLine} role="alert">
            <Icon name="xCircle" />
            {error.text}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" size={44} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size={44} loading={change.isPending}>
            Change PIN
          </Button>
        </div>
      </form>
    </Modal>
  );
}
