import { LockedDetails, LoginRequest, type MeResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { Logo } from '@vp/ui-tokens/logo';
import { type ReactElement, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { isApiError } from '@/shared/api';
import { Button, Notice, PinBoxes, TextField } from '@/shared/ui';

import { useLoginMutation } from '../api/mutations';
import { limitMobileDigits } from '../model/mobile-input';
import { lockedUntilLabel } from '../model/session';
import styles from './LoginCard.module.css';

type Field = 'mobile' | 'pin';
interface LoginError {
  text: string;
  second?: string;
  field?: Field;
}

const GENERIC = 'Something went wrong. Try again.';
const RATE_LIMITED = 'Too many tries. Wait a minute and try again.';

function firstFieldError(
  details: Record<string, unknown> | undefined,
): { field: Field; text: string } | null {
  const fieldErrors = details?.fieldErrors;
  if (typeof fieldErrors !== 'object' || fieldErrors === null) return null;
  for (const field of ['mobile', 'pin'] as const) {
    const text: unknown = Reflect.get(fieldErrors, field);
    if (typeof text === 'string') return { field, text };
  }
  return null;
}

/** The sign-in form (03 C.4.1). Calls `onSignedIn` with the session; the page handles the exit. */
export function LoginCard({
  notice,
  onSignedIn,
}: {
  notice: string | null;
  onSignedIn: (me: MeResponse) => void;
}): ReactElement {
  const [mobile, setMobile] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<LoginError | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const mobileRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const mutation = useLoginMutation();

  useEffect(() => {
    if (blockedUntil === null) return undefined;
    const timer = setTimeout(
      () => {
        setBlockedUntil(null);
      },
      Math.max(0, blockedUntil - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [blockedUntil]);

  const focus = (field: Field) => {
    (field === 'mobile' ? mobileRef : pinRef).current?.focus();
  };

  const block = (untilMs: number) => {
    if (untilMs > Date.now()) setBlockedUntil(untilMs);
  };

  const handleError = (err: unknown) => {
    if (!isApiError(err)) {
      setError({ text: GENERIC });
      return;
    }
    switch (err.code) {
      case 'INVALID_CREDENTIALS':
        setError({ text: err.message });
        setPin('');
        setShakeKey((k) => k + 1);
        focus('pin');
        return;
      case 'LOCKED': {
        const details = LockedDetails.safeParse(err.details);
        if (details.success && Date.parse(details.data.until) > Date.now()) {
          setError({ text: err.message, second: lockedUntilLabel(details.data.until) });
          block(Date.parse(details.data.until));
        } else {
          setError({ text: err.message });
        }
        return;
      }
      case 'RATE_LIMITED':
        setError({ text: RATE_LIMITED });
        if (err.retryAfterSeconds !== null) block(Date.now() + err.retryAfterSeconds * 1000);
        return;
      case 'VALIDATION_FAILED': {
        const first = firstFieldError(err.details);
        setError(first ? { text: first.text, field: first.field } : { text: err.message });
        if (first) focus(first.field);
        return;
      }
      case 'FORBIDDEN':
        setError({ text: err.message });
        return;
      default:
        setError({ text: GENERIC });
    }
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current || blockedUntil !== null) return;
    const parsed = LoginRequest.safeParse({ mobile, pin });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field: Field = issue?.path[0] === 'pin' ? 'pin' : 'mobile';
      setError({ text: issue?.message ?? GENERIC, field });
      focus(field);
      return;
    }
    inFlight.current = true;
    setError(null);
    mutation.mutate(parsed.data, {
      onSuccess: onSignedIn,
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
        <h1 className={styles.title}>Sign in to the back office</h1>
        <p className={styles.sub}>Owner and manager accounts only.</p>
      </div>
      {notice !== null && <Notice tone="info">{notice}</Notice>}
      <TextField
        ref={mobileRef}
        label="Mobile number"
        affix="+91"
        inputMode="numeric"
        autoComplete="username"
        placeholder="98200 00000"
        value={mobile}
        error={error?.field === 'mobile'}
        onChange={(e) => {
          setMobile(limitMobileDigits(e.target.value));
        }}
      />
      <div className={styles.pinField}>
        <span className={styles.label} aria-hidden="true">
          PIN
        </span>
        <PinBoxes
          ref={pinRef}
          label="PIN"
          length={6}
          value={pin}
          onChange={setPin}
          autoComplete="current-password"
          error={error?.field === 'pin'}
          shakeKey={shakeKey}
        />
        <div className={styles.error} data-testid="login-error" aria-live="assertive">
          {error && (
            <>
              <Icon name="xCircle" className={styles.errorIcon} />
              <span>
                {error.text}
                {error.second !== undefined && (
                  <span className={styles.second}>{error.second}</span>
                )}
              </span>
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
        disabled={blockedUntil !== null}
      >
        Sign in
      </Button>
      <p className={styles.footer}>
        <span>Forgot PIN? Ask the owner to reset it.</span>{' '}
        {/* The owner has no one to ask: the setup key from the server resets it (spec 17 §2). */}
        <Link to="/reset-pin" className={styles.footerLink}>
          Owner? Use the setup key
        </Link>
      </p>
    </form>
  );
}
