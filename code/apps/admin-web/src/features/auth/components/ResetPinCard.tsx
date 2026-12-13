import { OwnerRecoveryRequest } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { Logo } from '@vp/ui-tokens/logo';
import { type ReactElement, type SubmitEvent, useRef, useState } from 'react';
import { Link } from 'react-router';

import { isApiError } from '@/shared/api';
import { Button, PinBoxes, TextField } from '@/shared/ui';

import { useRecoverOwnerPinMutation } from '../api/mutations';
import styles from './LoginCard.module.css';

const FIELDS = ['newPin', 'confirmPin', 'setupKey'] as const;
type Field = (typeof FIELDS)[number];
interface ResetError {
  text: string;
  field?: Field;
}

const GENERIC = 'Something went wrong. Try again.';
const RATE_LIMITED = 'Too many tries. Wait an hour and try again.';

const asField = (value: unknown): Field | undefined => FIELDS.find((field) => field === value);

function firstFieldError(
  details: Record<string, unknown> | undefined,
): { field: Field; text: string } | null {
  const fieldErrors = details?.fieldErrors;
  if (typeof fieldErrors !== 'object' || fieldErrors === null) return null;
  for (const field of FIELDS) {
    const text: unknown = Reflect.get(fieldErrors, field);
    if (typeof text === 'string') return { field, text };
  }
  return null;
}

/**
 * Owner PIN reset with the setup key (spec 17 §2.5): new PIN twice and the key from the server.
 * The server checks everything again; this form only saves a round trip.
 */
export function ResetPinCard({ onReset }: { onReset: () => void }): ReactElement {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [error, setError] = useState<ResetError | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const newPinRef = useRef<HTMLInputElement>(null);
  const confirmPinRef = useRef<HTMLInputElement>(null);
  const setupKeyRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const mutation = useRecoverOwnerPinMutation();

  const showFieldError = (field: Field, text: string) => {
    setError({ text, field });
    if (field === 'confirmPin') {
      setConfirmPin('');
      setShakeKey((k) => k + 1);
    }
    const input =
      field === 'newPin' ? newPinRef : field === 'confirmPin' ? confirmPinRef : setupKeyRef;
    input.current?.focus();
  };

  const handleError = (err: unknown) => {
    if (!isApiError(err)) {
      setError({ text: GENERIC });
      return;
    }
    switch (err.code) {
      case 'VALIDATION_FAILED': {
        const first = firstFieldError(err.details);
        if (first) showFieldError(first.field, first.text);
        else setError({ text: err.message });
        return;
      }
      case 'FORBIDDEN':
        // The key is used up, switched off, or the reset is off: the message says what to do.
        setError({ text: err.message });
        return;
      case 'RATE_LIMITED':
        setError({ text: RATE_LIMITED });
        return;
      default:
        setError({ text: GENERIC });
    }
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    const parsed = OwnerRecoveryRequest.safeParse({ newPin, confirmPin, setupKey });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      showFieldError(asField(issue?.path[0]) ?? 'newPin', issue?.message ?? GENERIC);
      return;
    }
    inFlight.current = true;
    setError(null);
    mutation.mutate(parsed.data, {
      onSuccess: onReset,
      onError: handleError,
      onSettled: () => {
        inFlight.current = false;
      },
    });
  };

  return (
    <form className={styles.card} onSubmit={onSubmit} noValidate>
      <div className={styles.logo}>
        <Logo variant="color" size={36} />
      </div>
      <div className={styles.heading}>
        <h1 className={styles.title}>Reset the owner PIN</h1>
        <p className={styles.sub}>Use the setup key from the server. Each key works once.</p>
      </div>
      <div className={styles.pinField}>
        <span className={styles.label} aria-hidden="true">
          New PIN
        </span>
        <PinBoxes
          ref={newPinRef}
          label="New PIN"
          length={6}
          value={newPin}
          onChange={setNewPin}
          autoComplete="new-password"
          error={error?.field === 'newPin'}
        />
      </div>
      <div className={styles.pinField}>
        <span className={styles.label} aria-hidden="true">
          Confirm new PIN
        </span>
        <PinBoxes
          ref={confirmPinRef}
          label="Confirm new PIN"
          length={6}
          value={confirmPin}
          onChange={setConfirmPin}
          autoComplete="new-password"
          error={error?.field === 'confirmPin'}
          shakeKey={shakeKey}
        />
      </div>
      <div className={styles.pinField}>
        <TextField
          ref={setupKeyRef}
          label="Setup key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="vpsk_…"
          value={setupKey}
          error={error?.field === 'setupKey'}
          onChange={(e) => {
            setSetupKey(e.target.value);
          }}
        />
        <div className={styles.error} data-testid="reset-error" aria-live="assertive">
          {error && (
            <>
              <Icon name="xCircle" className={styles.errorIcon} />
              <span>{error.text}</span>
            </>
          )}
        </div>
      </div>
      <Button
        type="submit"
        size={52}
        fullWidth
        className={styles.submit}
        loading={mutation.isPending}
      >
        Reset PIN
      </Button>
      <p className={styles.footer}>
        <Link to="/login" className={styles.footerLink}>
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
