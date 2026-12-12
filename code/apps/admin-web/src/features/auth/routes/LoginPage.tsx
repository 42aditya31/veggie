import { useQueryClient } from '@tanstack/react-query';
import { type MeResponse } from '@vp/admin-contracts';
import { Logo } from '@vp/ui-tokens/logo';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import { authKeys } from '../api/keys';
import { useMeQuery } from '../api/queries';
import { LoginCard } from '../components/LoginCard';
import { LoginMosaic } from '../components/LoginMosaic';
import { loginNotice, safeReturnTo } from '../model/session';
import styles from './LoginPage.module.css';

const INTRO_MS = 600;

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `/login` (03 C.4.1, B.12). */
export default function LoginPage(): ReactElement {
  const [params] = useSearchParams();
  const target = safeReturnTo(params.get('returnTo'));
  const notice = loginNotice(params.get('notice'));
  const meQuery = useMeQuery();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  const onSignedIn = (me: MeResponse) => {
    setLeaving(true);
    client.setQueryData(authKeys.me, me);
    const go = () => void navigate(target, { replace: true });
    if (prefersReducedMotion()) go();
    else timer.current = setTimeout(go, INTRO_MS);
  };

  if (meQuery.isSuccess && !leaving) return <Navigate to={target} replace />;

  return (
    <main className={styles.backdrop}>
      <title>Sign in · Veggie Point Admin</title>
      {leaving ? (
        <div className={styles.intro} data-testid="login-intro">
          <Logo variant="color" mark="monogram" size={64} play />
        </div>
      ) : (
        <>
          {/* Decorative: the card carries the accessible logo. */}
          <aside className={styles.art} aria-hidden="true">
            <LoginMosaic />
            <div className={styles.artLogo}>
              <Logo variant="color" size={52} />
            </div>
          </aside>
          <div className={styles.formSide}>
            <LoginCard notice={notice} onSignedIn={onSignedIn} />
          </div>
        </>
      )}
    </main>
  );
}
