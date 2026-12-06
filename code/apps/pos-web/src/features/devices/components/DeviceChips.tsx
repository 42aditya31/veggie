import { Icon } from '@vp/ui-tokens/icons';

import { useUiStore } from '@/features/shell';
import { usePrinterStore } from '@/hardware/printer';
import { netMilli, useScaleStore } from '@/hardware/scale';

import { scaleChip } from '../lib/scale-labels';
import styles from './DeviceChips.module.css';

/** The scale and printer chips of the top bar (05 §C.3.1 #6–7); both open Counter devices. */
export function DeviceChips() {
  const readsScale = useUiStore(
    (s) => s.modal.kind === 'weightEntry' && s.modal.source === 'scale',
  );
  const scale = useScaleStore();
  const chip = scaleChip(scale, readsScale ? netMilli(scale) : undefined);
  const printing = usePrinterStore((s) => s.printing);
  const open = () => {
    useUiStore.getState().togglePopover('devices');
  };
  return (
    <>
      <button
        type="button"
        className={chip.ok ? styles.scaleOn : styles.scaleOff}
        aria-haspopup="dialog"
        onClick={open}
      >
        <span className={styles.dot} />
        <span className={styles.icon}>
          <Icon name="scale" />
        </span>
        {chip.label}
      </button>
      <button type="button" className={styles.printer} aria-haspopup="dialog" onClick={open}>
        <span className={styles.printerIcon}>
          <Icon name="printer" />
          {printing && <span className={styles.paper} />}
        </span>
        {printing ? 'Printing' : 'Ready'}
      </button>
    </>
  );
}
