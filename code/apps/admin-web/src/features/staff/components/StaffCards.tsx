import type { StaffOverviewResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useRef, useState } from 'react';

import { initials } from '@/shared/ui';

import { type StaffCard, staffCards } from '../model/staff-cards';
import styles from './Staff.module.css';

/** A manager card's "More actions" menu: Reset PIN, Deactivate login (03 C.16). */
function ActionsMenu({
  name,
  onReset,
  onDeactivate,
}: {
  name: string;
  onReset: () => void;
  onDeactivate: () => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    first.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (e.target instanceof Node && !box.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (run: () => void) => {
    setOpen(false);
    run();
  };

  return (
    <div ref={box} className={styles.menuBox}>
      <button
        type="button"
        className={styles.menuButton}
        aria-label={`More actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        <Icon name="sliders" />
      </button>
      {open ? (
        <div role="menu" aria-label={`Actions for ${name}`} className={styles.menu}>
          <button
            ref={first}
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              pick(onReset);
            }}
          >
            Reset PIN
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItemDanger}
            onClick={() => {
              pick(onDeactivate);
            }}
          >
            Deactivate login
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Card({
  card,
  onReset,
  onDeactivate,
}: {
  card: StaffCard;
  onReset: (id: number, name: string) => void;
  onDeactivate: (id: number, name: string) => void;
}): ReactElement {
  const { managerId } = card;
  return (
    <article className={styles.staffCard} aria-label={card.name}>
      <div className={styles.staffTop}>
        <span className={styles.staffAvatar} aria-hidden="true">
          {initials(card.name)}
          <span className={card.presence.online ? styles.presenceOn : styles.presenceOff} />
        </span>
        {managerId === null ? null : (
          <ActionsMenu
            name={card.name}
            onReset={() => {
              onReset(managerId, card.name);
            }}
            onDeactivate={() => {
              onDeactivate(managerId, card.name);
            }}
          />
        )}
      </div>
      <span className={styles.staffName}>{card.name}</span>
      <span className={styles.staffRole}>{card.roleLine}</span>
      {card.mobile === null ? null : <span className={styles.staffMeta}>{card.mobile}</span>}
      <span className={styles.staffMeta}>PIN ••••</span>
      <span className={card.presence.online ? styles.presenceTextOn : styles.presenceTextOff}>
        {card.presence.text}
      </span>
    </article>
  );
}

/** The staff cards (#82): back-office logins, then the counter staff. */
export function StaffCards({
  overview,
  now,
  onReset,
  onDeactivate,
}: {
  overview: StaffOverviewResponse;
  now: Date;
  onReset: (id: number, name: string) => void;
  onDeactivate: (id: number, name: string) => void;
}): ReactElement {
  return (
    <section className={styles.staffGrid} aria-label="Staff">
      {staffCards(overview, now).map((c) => (
        <Card key={c.key} card={c} onReset={onReset} onDeactivate={onDeactivate} />
      ))}
    </section>
  );
}
