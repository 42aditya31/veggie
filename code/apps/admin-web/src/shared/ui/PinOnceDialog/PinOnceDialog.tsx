import { type ReactElement } from 'react';

import { Button } from '../Button/Button';
import { Modal } from '../Modal/Modal';
import styles from './PinOnceDialog.module.css';

interface PinOnceDialogProps {
  title: string;
  sub?: string;
  pin: string;
  firstName: string;
  /** Back-office logins add how they sign in. */
  backOffice?: boolean;
  onDone: () => void;
}

/**
 * PIN shown once (03 C.18.3): an `alertdialog` that Esc and the scrim cannot close; only "Done".
 * The PIN lives in the caller's state and nowhere else.
 */
export function PinOnceDialog({
  title,
  sub,
  pin,
  firstName,
  backOffice = false,
  onDone,
}: PinOnceDialogProps): ReactElement {
  return (
    <Modal title={title} width={560} role="alertdialog" dismissable={false} onClose={onDone}>
      {sub === undefined ? null : <p className={styles.sub}>{sub}</p>}
      <div className={styles.pin} aria-label={`PIN ${pin.split('').join(' ')}`} role="img">
        {pin}
      </div>
      <p className={styles.helper}>
        Tell {firstName} this PIN now. It is shown only once and can&apos;t be seen again.
      </p>
      {backOffice ? (
        <p className={styles.helper}>They sign in with their mobile number and this PIN.</p>
      ) : null}
      <div className={styles.actions}>
        <Button size={44} onClick={onDone}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
