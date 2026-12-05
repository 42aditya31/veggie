import { type ReactElement } from 'react';
import { Outlet, useLocation, useMatches } from 'react-router';

import { useMeQuery } from '@/features/auth';

import styles from './AppShell.module.css';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

const titleOf = (handle: unknown): string | undefined =>
  typeof handle === 'object' &&
  handle !== null &&
  'title' in handle &&
  typeof handle.title === 'string'
    ? handle.title
    : undefined;

/** Sidebar + top bar + scrolling page area (03 B.6). Rendered only inside RequireAuth. */
export function AppShell(): ReactElement | null {
  const me = useMeQuery();
  const { pathname } = useLocation();
  const matches = useMatches();
  const title = matches.map((m) => titleOf(m.handle)).findLast((t) => t !== undefined) ?? '';

  if (!me.data) return null;

  return (
    <div className={styles.shell}>
      <Sidebar user={me.data.user} />
      <div className={styles.column}>
        <TopBar title={title} />
        <main className={`${styles.main} vp-thin`}>
          <div key={pathname} className={styles.page}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
