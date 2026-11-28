import styles from './App.module.css';

/**
 * The POS is a single screen driven by a typed state machine, not a URL router (ADR-008,
 * 05 §B.4). The ScreenHost, OverlayHost and BlockingHost replace this placeholder when the
 * shell feature lands.
 */
export function App() {
  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>Veggie Point POS</h1>
      <p className={styles.note}>
        Workspace foundation is running. Screens are built from 05_POS_FRONTEND_SPEC.md.
      </p>
    </main>
  );
}
