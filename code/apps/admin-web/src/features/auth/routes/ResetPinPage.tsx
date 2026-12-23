import { Logo } from '@vp/ui-tokens/logo';
import { type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { LoginMosaic } from '../components/LoginMosaic';
import { ResetPinCard } from '../components/ResetPinCard';
import { loginUrl } from '../model/session';
import styles from './LoginPage.module.css';

/**
 * `/reset-pin` (spec 17 §2.5): the owner sets a new PIN with the setup key, in the sign-in
 * layout. Public like `/login`; afterwards the owner signs in with the new PIN.
 */
export default function ResetPinPage(): ReactElement {
  const navigate = useNavigate();

  return (
    <main className={styles.backdrop}>
      <title>Reset owner PIN · Veggie Point Admin</title>
      {/* Decorative: the card carries the accessible logo. */}
      <aside className={styles.art} aria-hidden="true">
        <LoginMosaic />
        <div className={styles.artLogo}>
          <Logo variant="color" size={52} />
        </div>
      </aside>
      <div className={styles.formSide}>
        <ResetPinCard
          onReset={() => {
            void navigate(loginUrl('/dashboard', 'pin-reset'), { replace: true });
          }}
        />
      </div>
    </main>
  );
}
