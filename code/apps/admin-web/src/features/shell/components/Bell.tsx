import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { useMeQuery } from '@/features/auth';

import { useActivityQuery } from '../api/queries';
import { useBellSeen } from '../hooks/useBellSeen';
import { ActivityPanel } from './ActivityPanel';
import styles from './Bell.module.css';

const BELL_FEED = { limit: 12 };

/** Top-bar bell (03 B.6), for users who may see the dashboard and its activity (B.7). */
export function Bell(): ReactElement | null {
  const me = useMeQuery().data;
  if (!me?.permissions.includes('dashboard:view')) return null;
  return <BellButton userId={me.user.id} />;
}

function BellButton({ userId }: { userId: number }): ReactElement {
  const location = useLocation();
  const page = `${location.pathname}${location.search}`;
  const [open, setOpen] = useState(false);
  const feed = useActivityQuery(BELL_FEED);
  const items = feed.data?.items;
  const { unseen, markSeen } = useBellSeen(userId, items?.[0]?.seq ?? null);

  // A page change closes the panel, and closing marks everything seen (adjusted while rendering,
  // so the panel never shows on the new page and never reopens when the user comes back).
  const [renderedOn, setRenderedOn] = useState(page);
  if (renderedOn !== page) {
    setRenderedOn(page);
    if (open) {
      setOpen(false);
      markSeen();
    }
  }
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const panelId = useId();

  // Opening or closing marks everything seen (product doc, app shell "Notification bell").
  const toggle = () => {
    markSeen();
    setOpen(!open);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => {
      markSeen();
      setOpen(false);
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) === true) return;
      if (buttonRef.current?.contains(target) === true) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, markSeen]);

  return (
    <div className={styles.anchor}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.bell}
        aria-label="Notifications"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
      >
        <Icon name="bell" />
        {unseen && !open ? <span className={styles.dot} data-testid="bell-dot" /> : null}
      </button>
      {open ? (
        <ActivityPanel
          id={panelId}
          panelRef={panelRef}
          items={items}
          failed={feed.isError}
          onRetry={() => void feed.refetch()}
        />
      ) : null}
    </div>
  );
}
