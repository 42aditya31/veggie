import { type IconName } from '@vp/ui-tokens/icons';

export interface NavItem {
  path: string;
  label: string;
  icon: IconName;
}

/** Sidebar items in order, shown to both roles (03 B.6). Labels are also the page titles. */
export const navItems: readonly NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/prices', label: 'Prices & stock', icon: 'tag' },
  { path: '/products', label: 'Products', icon: 'packet' },
  { path: '/stock', label: 'Stock & wastage', icon: 'crate' },
  { path: '/customers', label: 'Customers', icon: 'users' },
  { path: '/invoices', label: 'Invoices', icon: 'receipt' },
  { path: '/payments', label: 'Payments & day close', icon: 'cash' },
  { path: '/reports', label: 'Reports', icon: 'chart' },
  { path: '/employees', label: 'Employees & salary', icon: 'wallet' },
  { path: '/expenses', label: 'Expenses & advances', icon: 'ledger' },
  { path: '/terminals', label: 'Cashiers & POS', icon: 'monitor' },
  { path: '/staff', label: 'Staff & roles', icon: 'user' },
  { path: '/settings', label: 'Settings', icon: 'sliders' },
];

/** Index of the nav item that owns `pathname` (its own path or a sub-path), or -1. */
export function activeNavIndex(pathname: string): number {
  return navItems.findIndex(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`),
  );
}
