import { useQueryClient } from '@tanstack/react-query';
import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { playSound, useUiStore } from '@/features/shell';
import {
  connectSerialPrinter,
  disconnectSerialPrinter,
  paperOf,
  printReceipt,
  serialPrinterSupported,
  testReceiptModel,
  usePrinterStore,
} from '@/hardware/printer';
import { scaleAdapter, scaleReady, useScaleStore } from '@/hardware/scale';
import { ensureDeviceConfig, useDeviceConfig } from '@/shared/api/queries';
import { readPrefs, writePrefs } from '@/shared/lib/prefs';

import { scaleRow } from '../lib/scale-labels';
import styles from './DevicesPopover.module.css';

const PRINT_FAILED = 'Printer not found. Check the printer and try again.';

/** "Counter devices" (05 §C.10, POS v3 L232–241): scale, bill printer and sounds. */
export default function DevicesPopover() {
  const qc = useQueryClient();
  const ui = useUiStore.getState;
  const scale = useScaleStore();
  const ready = scaleReady(scale);
  const width = useDeviceConfig().data?.terminal.printerWidthMm ?? 80;
  const printerFailed = usePrinterStore((s) => s.lastFailed);
  const printerError = usePrinterStore((s) => s.lastError);
  const serial = usePrinterStore((s) => s.serial);
  const [muted, setMuted] = useState(() => readPrefs().soundsMuted);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.focus();
  }, []);

  const connect = async () => {
    if (scale.connection === 'unsupported') {
      ui().toast('This browser can’t open USB scales. Use Chrome or Edge on the counter PC.');
      return;
    }
    await scaleAdapter().connect({ interactive: true });
    if (useScaleStore.getState().connection === 'connected') {
      useScaleStore.getState().setEnabled(true);
      ui().closePopover();
      ui().toast('Scale connected over USB');
      playSound('chime');
    } else {
      ui().toast('Scale not connected');
    }
  };
  const disconnect = async () => {
    await scaleAdapter().disconnect({ forget: true });
    ui().toast('Scale disconnected · weights are typed by hand');
  };
  const printTest = async () => {
    ui().closePopover();
    try {
      const device = await ensureDeviceConfig(qc);
      const result = await printReceipt({
        model: testReceiptModel(device, new Date().toISOString()),
        paper: paperOf(device),
        purpose: 'test',
      });
      ui().toast(result.ok ? 'Test bill printed' : (result.detail ?? PRINT_FAILED));
    } catch {
      ui().toast(PRINT_FAILED);
    }
  };
  const connectPrinter = async () => {
    if (!serialPrinterSupported()) {
      ui().toast(
        'This browser can’t open Bluetooth printers. Use Chrome or Edge on the counter PC.',
      );
      return;
    }
    if (await connectSerialPrinter()) {
      ui().toast('Bill printer connected');
      playSound('chime');
    } else {
      ui().toast('No printer answered on that port. Switch the printer on and pick its port.');
    }
  };
  const disconnectPrinter = async () => {
    await disconnectSerialPrinter();
    ui().toast('Bluetooth printer disconnected · bills print to the default printer');
  };
  const printerStatus =
    serial === 'off'
      ? `${String(width)} mm thermal · prints to this computer's default printer`
      : serial === 'connecting'
        ? 'Connecting to the Bluetooth printer…'
        : serial === 'lost'
          ? 'Bluetooth printer not answering · switch it on and keep it near the PC'
          : printerFailed && printerError !== null
            ? printerError
            : `${String(width)} mm thermal · Bluetooth printer connected`;
  const toggleSounds = () => {
    const next = !muted;
    writePrefs({ ...readPrefs(), soundsMuted: next });
    setMuted(next);
  };

  return (
    <>
      <button
        type="button"
        className={styles.catcher}
        aria-label="Close counter devices"
        tabIndex={-1}
        onClick={() => {
          ui().closePopover();
        }}
      />
      <div
        ref={card}
        className={styles.card}
        role="dialog"
        aria-labelledby="vp-devices-title"
        tabIndex={-1}
      >
        <span id="vp-devices-title" className={styles.heading}>
          Counter devices
        </span>
        <Device icon="scale" ok={ready} name="Weighing scale" status={scaleRow(scale)}>
          {scale.connection === 'connected' ? (
            <Action onClick={() => void disconnect()}>Disconnect</Action>
          ) : (
            <Action onClick={() => void connect()}>Connect USB scale</Action>
          )}
          {scale.connection !== 'unsupported' && (
            <Action
              onClick={() => {
                useScaleStore.getState().setEnabled(!scale.enabled);
              }}
            >
              {scale.enabled ? 'Turn off · type weights' : 'Turn on'}
            </Action>
          )}
        </Device>
        <Device
          icon="printer"
          ok={!printerFailed && serial !== 'lost'}
          name="Bill printer"
          status={printerStatus}
        >
          {serial === 'off' ? (
            <Action onClick={() => void connectPrinter()}>Connect Bluetooth printer</Action>
          ) : (
            <Action onClick={() => void disconnectPrinter()}>Disconnect printer</Action>
          )}
          <Action onClick={() => void printTest()}>Print test bill</Action>
        </Device>
        <Device
          icon="bell"
          ok={!muted}
          off={muted}
          name="Sounds"
          status={muted ? 'Off · no beeps' : 'On · beeps for add, sale and error'}
        >
          <Action onClick={toggleSounds}>{muted ? 'Turn on sounds' : 'Turn off sounds'}</Action>
        </Device>
        {import.meta.env.MODE !== 'production' && scale.lastRawLine !== null && (
          <span className={styles.raw}>Last line: {scale.lastRawLine}</span>
        )}
      </div>
    </>
  );
}

function Device(props: {
  icon: IconName;
  ok: boolean;
  off?: boolean;
  name: string;
  status: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.device} role="group" aria-label={props.name}>
      <span className={props.ok ? styles.tileOk : styles.tileBad}>
        <Icon name={props.icon} />
      </span>
      <span className={styles.body}>
        <span className={styles.texts}>
          <span className={styles.name}>
            <span
              className={
                props.off === true ? styles.dotOff : props.ok ? styles.dotOk : styles.dotBad
              }
            />
            {props.name}
          </span>
          <span className={styles.status}>{props.status}</span>
        </span>
        <span className={styles.actions}>{props.children}</span>
      </span>
    </div>
  );
}

function Action({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={styles.action} onClick={onClick}>
      {children}
    </button>
  );
}
