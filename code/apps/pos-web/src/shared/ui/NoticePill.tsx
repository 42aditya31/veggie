import styles from './NoticePill.module.css';

/** The amber message pill of the sign-in header (POS v3 L180), also used on pairing (05 §C.1). */
export function NoticePill({ text }: { text: string }) {
  return (
    <span className={styles.pill} role="status">
      {text}
    </span>
  );
}
