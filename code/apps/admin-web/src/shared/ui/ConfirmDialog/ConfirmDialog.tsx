import { type ReactElement } from 'react';

import { Button } from '../Button/Button';
import { Modal } from '../Modal/Modal';
import styles from './ConfirmDialog.module.css';

interface ConfirmDialogProps {
  title: string;
  /** Omitted when there is nothing to add to the title. */
  body?: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * C.18.2 confirmation: Modal 420, Cancel first (focus starts there), the confirm button on the
 * right. Esc and the scrim cancel.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  tone,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps): ReactElement {
  return (
    <Modal title={title} width={420} onClose={onCancel}>
      {body === undefined ? null : <p className={styles.body}>{body}</p>}
      <div className={styles.actions}>
        <Button variant="secondary" size={44} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant={tone === 'danger' ? 'danger' : 'primary'}
          size={44}
          loading={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
