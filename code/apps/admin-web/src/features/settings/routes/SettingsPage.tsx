import { useQueryClient } from '@tanstack/react-query';
import {
  SettingsConflictDetails,
  UpdateSettingsRequest,
  type GstMode,
  type SettingsResponse,
} from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import {
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useBlocker, useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import {
  Button,
  ChipGroup,
  ConfirmDialog,
  ErrorState,
  Notice,
  Skeleton,
  StickySaveBar,
  TextField,
  toastBus,
} from '@/shared/ui';

import { settingsKeys, useSettingsQuery, useUpdateSettings } from '../api/settings';
import { ApprovalPinModal } from '../components/ApprovalPinModal';
import styles from '../components/Settings.module.css';
import {
  areaLine,
  formFromSettings,
  isDirty,
  rebaseForm,
  settingsIssue,
  type SettingsForm,
  seriesLabel,
  toUpdateRequest,
} from '../model/form';

/** `/settings?approvalPin=1` (03 C.17). */
export default function SettingsPage(): ReactElement | null {
  const me = useMeQuery().data;
  const query = useSettingsQuery();
  if (me === undefined) return null;
  if (query.isError && !query.data) {
    return (
      <div className={styles.page}>
        <ErrorState
          onRetry={() => void query.refetch()}
          requestId={isApiError(query.error) ? query.error.requestId : null}
        />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className={styles.page} aria-hidden="true">
        <Skeleton width="100%" height={420} />
      </div>
    );
  }
  return <SettingsView settings={query.data} canEdit={me.permissions.includes('settings:edit')} />;
}

function Card({
  title,
  children,
  innerRef,
}: {
  title: string;
  children: ReactNode;
  innerRef?: Ref<HTMLElement>;
}): ReactElement {
  const id = useId();
  return (
    <section ref={innerRef} className={styles.card} aria-labelledby={id}>
      <h2 id={id} className={styles.cardTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function SettingsView({
  settings: latest,
  canEdit,
}: {
  settings: SettingsResponse;
  canEdit: boolean;
}): ReactElement {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const save = useUpdateSettings();
  // The snapshot the form edits against (its version is the If-Match, B.10.4). A newer version —
  // own GST switch or save, a 412, another device — is merged in place: untouched fields take the
  // new values, typed ones stay (03 C.18.1); no remount, so focus stays where it is.
  const [settings, setBase] = useState(latest);
  const [form, setForm] = useState<SettingsForm>(() => formFromSettings(latest));
  if (latest.version !== settings.version) {
    setBase(latest);
    setForm(rebaseForm(form, settings, latest));
  }
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [gstError, setGstError] = useState<string | null>(null);
  const [pendingRegular, setPendingRegular] = useState(false);
  const gstinRef = useRef<HTMLInputElement>(null);
  const gstCardRef = useRef<HTMLElement>(null);

  const dirty = canEdit && isDirty(form, settings);
  const issue = settingsIssue(form, settings);
  const clientError = issue?.message ?? null;
  const shown = (attempted ? clientError : null) ?? serverError;
  const invalid = (field: keyof SettingsForm) => attempted && issue?.field === field;
  // Another device (or a 412) already on Regular ends a pending switch.
  const shownMode: GstMode =
    pendingRegular && settings.gstMode !== 'regular' ? 'regular' : settings.gstMode;
  const regular = shownMode === 'regular';

  // Leaving with unsaved changes asks first (03 C.17, C.18.2).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (pendingRegular) gstinRef.current?.focus();
  }, [pendingRegular]);

  const set = (patch: Partial<SettingsForm>) => {
    if (!canEdit) return;
    setForm((current) => ({ ...current, ...patch }));
    setServerError(null);
    setGstError(null);
  };

  const onError = (error: unknown) => {
    if (!isApiError(error)) return;
    if (error.code === 'PRECONDITION_FAILED') {
      const details = SettingsConflictDetails.safeParse(error.details);
      if (details.success) client.setQueryData(settingsKeys.all, details.data.current);
      else void client.invalidateQueries({ queryKey: settingsKeys.all });
      toastBus.show({ tone: 'info', text: 'Updated elsewhere. Showing the latest.' });
    } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
      if (pendingRegular) setGstError(error.message);
      else setServerError(error.message);
    }
  };

  const onSave = () => {
    setAttempted(true);
    if (clientError !== null || save.isPending) return;
    const body = UpdateSettingsRequest.safeParse(toUpdateRequest(form, settings));
    if (!body.success) return;
    void save.mutateAsync({ version: settings.version, body: body.data }).then(() => {
      setAttempted(false);
      toastBus.show({ text: 'Settings saved' });
    }, onError);
  };

  const switchGst = (mode: GstMode, gstin?: string) => {
    void save
      .mutateAsync({
        version: settings.version,
        body: { gstMode: mode, ...(gstin === undefined ? {} : { gstin }) },
      })
      .then(() => {
        setPendingRegular(false);
        toastBus.show({
          text:
            mode === 'regular' ? 'Bills now print as “Tax Invoice”' : 'Bills now print as “Bill”',
        });
      }, onError);
  };

  const onGst = (mode: GstMode) => {
    if (!canEdit || save.isPending) return;
    setServerError(null);
    setGstError(null);
    if (mode === 'none') {
      setPendingRegular(false);
      if (settings.gstMode !== 'none') switchGst('none');
      return;
    }
    if (settings.gstMode === 'regular') return;
    // Regular with a stored GSTIN switches at once; without one the GSTIN is asked first.
    if (settings.gstin !== null) switchGst('regular');
    else setPendingRegular(true);
  };

  const onSwitchRegular = () => {
    const gstin = form.gstin.trim().toUpperCase();
    const body = UpdateSettingsRequest.safeParse({ gstMode: 'regular', gstin });
    if (gstin === '') {
      setGstError('Enter the GSTIN.');
      return;
    }
    if (!body.success) {
      setGstError(body.error.issues[0]?.message ?? '');
      return;
    }
    switchGst('regular', gstin);
  };

  return (
    <div className={styles.page}>
      {canEdit ? null : <Notice tone="info">Only the owner can change settings.</Notice>}
      <div className={styles.columns}>
        <div className={styles.column}>
          <Card title="Shop profile">
            <div className={styles.grid2}>
              <TextField
                label="Shop name"
                error={invalid('shopName')}
                readOnly={!canEdit}
                maxLength={60}
                value={form.shopName}
                onChange={(event) => {
                  set({ shopName: event.target.value });
                }}
              />
              <TextField
                label="Phone"
                error={invalid('shopPhone')}
                readOnly={!canEdit}
                inputMode="tel"
                maxLength={20}
                value={form.shopPhone}
                onChange={(event) => {
                  set({ shopPhone: event.target.value });
                }}
              />
              <TextField
                className={styles.full}
                label="Address on bills"
                error={invalid('shopAddress')}
                readOnly={!canEdit}
                maxLength={300}
                value={form.shopAddress}
                onChange={(event) => {
                  set({ shopAddress: event.target.value });
                }}
              />
            </div>
          </Card>
          <Card title="GST" innerRef={gstCardRef}>
            <ChipGroup<GstMode>
              label="GST"
              value={shownMode}
              disabled={!canEdit}
              onChange={onGst}
              options={[
                { value: 'none', label: 'Not registered' },
                { value: 'regular', label: 'Regular GST' },
              ]}
            />
            <p className={styles.note}>
              {regular
                ? 'Regular GST: bills print as “Tax Invoice” with your GSTIN.'
                : 'Not registered: bills print as “Bill” with no tax lines. Switch any time when you register.'}
            </p>
            {regular || settings.gstin !== null ? (
              <TextField
                ref={gstinRef}
                className={styles.mono}
                label="GSTIN"
                readOnly={!canEdit || !regular}
                error={gstError !== null || invalid('gstin')}
                maxLength={15}
                autoComplete="off"
                value={form.gstin}
                onChange={(event) => {
                  set({ gstin: event.target.value.toUpperCase() });
                }}
              />
            ) : null}
            {gstError === null ? null : (
              <p className={styles.errorLine} role="alert">
                <Icon name="xCircle" />
                {gstError}
              </p>
            )}
            {pendingRegular ? (
              <div className={styles.actions}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPendingRegular(false);
                    setGstError(null);
                    // The Cancel button leaves with the pending switch: focus goes back to the choice.
                    gstCardRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
                  }}
                >
                  Cancel
                </Button>
                <Button loading={save.isPending} onClick={onSwitchRegular}>
                  Switch to Regular GST
                </Button>
              </div>
            ) : null}
            <div className={styles.receipt} aria-label="Receipt preview">
              <span className={styles.receiptShop}>{settings.shopName.toUpperCase()}</span>
              <span>{areaLine(settings.shopAddress)}</span>
              {settings.gstMode === 'regular' && settings.gstin !== null ? (
                <span>GSTIN {settings.gstin}</span>
              ) : null}
              <span key={settings.gstMode} className={styles.receiptTitle}>
                {settings.gstMode === 'regular' ? 'TAX INVOICE' : 'BILL'}
              </span>
            </div>
            <p className={styles.note}>Bill title changes on every new receipt and invoice.</p>
          </Card>
          <Card title="Invoice series">
            <div className={styles.series}>
              {settings.numberSeries.map((s) => (
                <div key={s.key} className={styles.seriesRow}>
                  <span>{seriesLabel(s.key)}</span>
                  <span className={styles.seriesCode}>{s.nextCode}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className={styles.column}>
          <Card title="UPI">
            <TextField
              className={styles.mono}
              label="UPI ID shown on QR"
              error={invalid('upiId')}
              readOnly={!canEdit}
              maxLength={256}
              autoComplete="off"
              value={form.upiId}
              onChange={(event) => {
                set({ upiId: event.target.value });
              }}
            />
          </Card>
          <Card title="Counter rules">
            <TextField
              label="Refund limit without a PIN"
              error={invalid('editLimit')}
              affix="₹"
              readOnly={!canEdit}
              inputMode="decimal"
              autoComplete="off"
              value={form.editLimit}
              onChange={(event) => {
                const next = event.target.value.replace(/[₹,\s]/g, '');
                if (/^\d{0,9}(\.\d{0,2})?$/.test(next)) set({ editLimit: next });
              }}
            />
            <p className={styles.helper}>
              Cashiers can refund up to this amount on their own bills without a manager or owner
              PIN.
            </p>
            <div className={styles.pinRow}>
              <span className={styles.pinLabel}>
                Owner approval PIN
                <span className={styles.note}>PIN ••••</span>
              </span>
              {canEdit ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setParams((prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('approvalPin', '1');
                      return next;
                    });
                  }}
                >
                  Change PIN
                </Button>
              ) : null}
            </div>
          </Card>
          <Card title="First-time setup">
            <p className={styles.note}>
              Six short steps: shop, GST, UPI, products, staff and printer.
            </p>
            <div>
              <Button variant="tonal" disabled>
                Run setup wizard
              </Button>
            </div>
            <p className={styles.note}>Coming in a later version.</p>
          </Card>
        </div>
      </div>

      {dirty ? (
        <StickySaveBar label="Unsaved changes">
          {shown === null ? (
            <span className={styles.barText}>Unsaved changes</span>
          ) : (
            <p className={styles.errorLine} role="alert">
              <Icon name="xCircle" />
              {shown}
            </p>
          )}
          <span className={styles.spacer} />
          <Button
            variant="ghost"
            size={44}
            onClick={() => {
              setForm(formFromSettings(settings));
              setAttempted(false);
              setServerError(null);
            }}
          >
            Discard
          </Button>
          <Button size={44} loading={save.isPending} onClick={onSave}>
            Save settings
          </Button>
        </StickySaveBar>
      ) : null}
      {params.get('approvalPin') === '1' && canEdit ? (
        <ApprovalPinModal
          onClose={() => {
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.delete('approvalPin');
                return next;
              },
              { replace: true },
            );
          }}
        />
      ) : null}
      {blocker.state === 'blocked' ? (
        <ConfirmDialog
          title="Discard changes?"
          body="Your changes to these settings are not saved."
          confirmLabel="Discard"
          tone="danger"
          onConfirm={() => {
            blocker.proceed();
          }}
          onCancel={() => {
            blocker.reset();
          }}
        />
      ) : null}
    </div>
  );
}
