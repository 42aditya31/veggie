import { type MeResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { Logo } from '@vp/ui-tokens/logo';
import { type ReactElement, useCallback, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';

import { useSignOut } from '@/features/auth';
import { Avatar } from '@/shared/ui';

import { activeNavIndex, navItems } from '../model/nav-items';
import styles from './Sidebar.module.css';
import { UserMenu } from './UserMenu';

const ROLE_LABEL: Record<MeResponse['user']['role'], string> = {
  owner: 'Owner',
  manager: 'Manager',
};
const ITEM_STEP_PX = 46;

export function Sidebar({ user }: { user: MeResponse['user'] }): ReactElement {
  const { pathname } = useLocation();
  const active = activeNavIndex(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  // Lives here, not in UserMenu: the request must finish even if the menu closes meanwhile.
  const { signOut, isPending } = useSignOut();
  const footerRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  return (
    <aside className={styles.sidebar}>
      <div className={styles.logoRow}>
        <Link to="/dashboard" className={styles.logoLink} aria-label="Veggie Point — Dashboard">
          <Logo variant="color" size={24} tagline={false} />
        </Link>
      </div>
      <nav aria-label="Main" className={`${styles.nav} vp-thin`}>
        <div className={styles.overline} aria-hidden="true">
          Menu
        </div>
        <div className={styles.list}>
          <span
            className={styles.indicator}
            data-testid="nav-indicator"
            aria-hidden="true"
            style={{
              transform: `translateY(${Math.max(active, 0) * ITEM_STEP_PX}px)`,
              opacity: active < 0 ? 0 : 1,
            }}
          />
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                isActive ? `${styles.item} ${styles.active}` : styles.item
              }
            >
              <Icon name={item.icon} className={styles.icon} />
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <div className={styles.footer}>
        {menuOpen && (
          <UserMenu
            onClose={closeMenu}
            anchorRef={footerRef}
            onSignOut={signOut}
            signingOut={isPending}
          />
        )}
        <button
          ref={footerRef}
          type="button"
          className={styles.user}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => {
            setMenuOpen((open) => !open);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setMenuOpen(true);
            }
          }}
        >
          <Avatar name={user.name} />
          <span className={styles.who}>
            <span className={styles.name}>{user.name}</span>
            <span className={styles.role}>{ROLE_LABEL[user.role]}</span>
          </span>
        </button>
      </div>
    </aside>
  );
}
