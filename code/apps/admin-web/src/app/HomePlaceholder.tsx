import styles from './placeholder.module.css';

/** Bootstrap placeholder. It proves the shell renders, and the first feature PR replaces it. */
export function HomePlaceholder() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Veggie Point Admin</h1>
      <p className={styles.note}>
        Workspace foundation is running. Pages are built from 03_ADMIN_FRONTEND_SPEC.md.
      </p>
    </main>
  );
}
