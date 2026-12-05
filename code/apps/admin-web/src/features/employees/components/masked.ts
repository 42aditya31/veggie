import { formatInr } from '@vp/domain';

/** Hidden money (02 §7.1): the server left it out for this role; never ₹0. */
export const MASKED = '₹ ••••';

export const money = (paise: number | undefined): string =>
  paise === undefined ? MASKED : formatInr(paise);
