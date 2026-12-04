import { iconNames, type IconName } from '@vp/ui-tokens/icons';

const isIconName = (name: string): name is IconName =>
  (iconNames as readonly string[]).includes(name);

/** The product's own icon when the icon set has it, else a leaf. */
export function productIcon(name: string): IconName {
  return isIconName(name) ? name : 'leaf';
}
