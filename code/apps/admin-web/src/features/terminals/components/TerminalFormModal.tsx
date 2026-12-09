import { useQueryClient } from '@tanstack/react-query';
import {
  CreateTerminalRequest,
  TerminalConflictDetails,
  UpdateTerminalRequest,
  type TerminalRow,
} from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { isApiError } from '@/shared/api';
import { Button, ChipGroup, Modal, TextField, toastBus } from '@/shared/ui';

import { terminalKeys } from '../api/keys';
import { useCreateTerminal, useUpdateTerminal } from '../api/mutations';
import styles from './Terminals.module.css';

type Mode = { kind: 'add'; suggestedName: string } | { kind: 'edit'; terminal: TerminalRow };

interface Form {
  name: string;
  location: string;
  deviceLabel: string;
  printerWidthMm: 58 | 80;
}

const fromRow = (t: TerminalRow): Form => ({
  name: t.name,
  location: t.location,
  deviceLabel: t.deviceLabel,
  printerWidthMm: t.printerWidthMm,
});

/**
 * "Add POS terminal" and "Edit {Counter}" (03 C.15). Edit sends only the changed fields with
 * If-Match; a stale version answers 412 with the latest, which replaces the form.
 */
export function TerminalFormModal({
  mode,
  onClose,
}: {
  mode: Mode;
  onClose: () => void;
}): ReactElement {
  const client = useQueryClient();
  const create = useCreateTerminal();
  const update = useUpdateTerminal();
  const [base, setBase] = useState<TerminalRow | null>(mode.kind === 'edit' ? mode.terminal : null);
  const [form, setForm] = useState<Form>(
    base === null
      ? {
          name: mode.kind === 'add' ? mode.suggestedName : '',
          location: '',
          deviceLabel: '',
          printerWidthMm: 80,
        }
      : fromRow(base),
  );
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const pending = create.isPending || update.isPending;

  const clientError = form.name.trim() === '' ? 'Name the counter.' : null;
  const shown = (attempted ? clientError : null) ?? serverError;
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setServerError(null);
  };

  const onFailure = (error: unknown) => {
    if (!isApiError(error)) return;
    if (error.code === 'PRECONDITION_FAILED' && base !== null) {
      const details = TerminalConflictDetails.safeParse(error.details);
      if (details.success) {
        setBase(details.data.current);
        setForm(fromRow(details.data.current));
        setAttempted(false);
      } else {
        void client.invalidateQueries({ queryKey: terminalKeys.all });
      }
      toastBus.show({ tone: 'info', text: 'Updated elsewhere. Showing the latest.' });
    } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
      setServerError(error.message);
    }
  };

  const onSubmit = () => {
    setAttempted(true);
    if (clientError !== null || pending) return;
    if (base === null) {
      const body = CreateTerminalRequest.safeParse({
        name: form.name.trim(),
        ...(form.location.trim() === '' ? {} : { location: form.location.trim() }),
        ...(form.deviceLabel.trim() === '' ? {} : { deviceLabel: form.deviceLabel.trim() }),
      });
      if (!body.success) {
        setServerError(body.error.issues[0]?.message ?? '');
        return;
      }
      void create.mutateAsync(body.data).then((t) => {
        toastBus.show({ text: `${t.name} added · ${t.code}` });
        onClose();
      }, onFailure);
      return;
    }
    const changed: Record<string, unknown> = {};
    if (form.name.trim() !== base.name) changed.name = form.name.trim();
    if (form.location.trim() !== base.location) changed.location = form.location.trim();
    if (form.deviceLabel.trim() !== base.deviceLabel) changed.deviceLabel = form.deviceLabel.trim();
    if (form.printerWidthMm !== base.printerWidthMm) changed.printerWidthMm = form.printerWidthMm;
    if (Object.keys(changed).length === 0) {
      onClose();
      return;
    }
    const body = UpdateTerminalRequest.safeParse(changed);
    if (!body.success) {
      setServerError(body.error.issues[0]?.message ?? '');
      return;
    }
    void update
      .mutateAsync({ code: base.code, version: base.version, body: body.data })
      .then((t) => {
        toastBus.show({ text: `${t.name} updated` });
        onClose();
      }, onFailure);
  };

  const title = base === null ? 'Add POS terminal' : `Edit ${base.name}`;
  return (
    <Modal title={title} width={480} onClose={onClose}>
      <form
        className={styles.modalBody}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {base === null ? (
          <p className={styles.sub}>
            Gets the next POS ID automatically. Open the POS on the new device and pair it with a
            code from this card.
          </p>
        ) : null}
        <TextField
          label="Counter name"
          maxLength={40}
          value={form.name}
          onChange={(event) => {
            set({ name: event.target.value });
          }}
        />
        <TextField
          label="Location in shop"
          placeholder="e.g. Near the billing exit"
          maxLength={80}
          value={form.location}
          onChange={(event) => {
            set({ location: event.target.value });
          }}
        />
        <TextField
          label="Device"
          placeholder="e.g. Android tablet · 58 mm printer"
          maxLength={80}
          value={form.deviceLabel}
          onChange={(event) => {
            set({ deviceLabel: event.target.value });
          }}
        />
        {base === null ? null : (
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Printer paper</span>
            <ChipGroup<58 | 80>
              label="Printer paper"
              value={form.printerWidthMm}
              onChange={(printerWidthMm) => {
                set({ printerWidthMm });
              }}
              options={[
                { value: 80, label: '80 mm' },
                { value: 58, label: '58 mm' },
              ]}
            />
          </div>
        )}
        {shown === null ? null : (
          <p className={styles.errorLine} role="alert">
            <Icon name="xCircle" />
            {shown}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" size={44} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size={44} loading={pending}>
            {base === null ? 'Add terminal' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
