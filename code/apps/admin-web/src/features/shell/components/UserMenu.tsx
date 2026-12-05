import { type ReactElement, type RefObject, useEffect, useRef } from 'react';

import styles from './UserMenu.module.css';

interface UserMenuProps {
  onClose: () => void;
  /** The footer button that opened the menu: clicks on it don't count as outside, focus returns to it. */
  anchorRef: RefObject<HTMLButtonElement | null>;
  onSignOut: () => void;
  /** While true the item stays focusable (aria-disabled) so Esc still reaches the menu. */
  signingOut: boolean;
}

/** Popover above the sidebar footer (03 B.6). Esc or an outside click closes it. */
export function UserMenu({
  onClose,
  anchorRef,
  onSignOut,
  signingOut,
}: UserMenuProps): ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    const onDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        menuRef.current?.contains(target) === true ||
        anchorRef.current?.contains(target) === true
      )
        return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
    };
  }, [anchorRef, onClose]);

  return (
    <div
      ref={menuRef}
      className={styles.menu}
      role="menu"
      aria-label="Account"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
          anchorRef.current?.focus();
        }
      }}
    >
      <button
        ref={firstRef}
        type="button"
        role="menuitem"
        className={styles.item}
        aria-disabled={signingOut || undefined}
        onClick={() => {
          if (!signingOut) onSignOut();
        }}
      >
        Sign out
      </button>
    </div>
  );
}
