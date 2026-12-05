import type { AttentionItem } from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';
import type { IconName } from '@vp/ui-tokens/icons';

import { formatQty } from '@/shared/lib/format';

export interface AttentionRow {
  title: string;
  sub: string;
  href: string;
  icon: IconName;
  tone: 'amber' | 'danger' | 'info';
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
/** "Shree Dairy · 15-day credit" → "Shree Dairy" (the payee text before its first " · "). */
const payeeName = (payee: string) => payee.split(' · ')[0] ?? payee;

/** One "Needs attention" row (03 C.5), composed in the server's order. */
export function attentionRow(item: AttentionItem): AttentionRow {
  switch (item.kind) {
    case 'costs_not_entered':
      return {
        title: `Today's cost not entered for ${plural(item.count, 'product', 'products')}`,
        sub: 'Prices stay at yesterday’s rate until you do',
        href: '/prices',
        icon: 'tag',
        tone: 'amber',
      };
    case 'bills_due_this_week':
      return {
        title: `${plural(item.count, 'bill', 'bills')} due this week · ${formatInr(item.amountPaise)}`,
        sub: item.payees.map(payeeName).join(' · '),
        href: '/expenses',
        icon: 'receipt',
        tone: 'danger',
      };
    case 'salary_still_to_pay':
      return {
        title: `Salary still to pay · ${formatInr(item.amountPaise)}`,
        sub: `Due by ${formatDate(item.dueOn)}`,
        href: '/employees',
        icon: 'wallet',
        tone: 'amber',
      };
    case 'stock_mismatches':
      return {
        title: plural(item.count, 'stock mismatch', 'stock mismatches'),
        sub: item.productNames.map((n) => `${n} sold below zero`).join(' · '),
        href: '/stock?tab=mismatches',
        icon: 'alert',
        tone: 'danger',
      };
    case 'running_low':
      return {
        title: `${plural(item.count, 'item', 'items')} running low`,
        sub: item.items.map((i) => `${i.name} ${formatQty(i.onHandMilli, i.unit)}`).join(' · '),
        href: '/stock',
        icon: 'crate',
        tone: 'amber',
      };
    case 'day_not_closed':
      return {
        title: 'Day not closed yet',
        sub: 'Count notes and coins after 9 PM',
        href: '/payments',
        icon: 'cash',
        tone: 'info',
      };
  }
}
