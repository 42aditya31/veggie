import { useQueryClient } from '@tanstack/react-query';
import {
  SettingsConflictDetails,
  UpdateSettingsRequest,
  type SettingsResponse,
} from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, type ReactNode, useId, useState } from 'react';
import { useBlocker, useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import {
  Button,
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

function Card({ title, children }: { title: string; children: ReactNode }): ReactElement {
  const id = useId();
  return (
    <section className={styles.card} aria-labelledby={id}>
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
  // own save, a 412, another device — is merged in place: untouched fields take the
  // new values, typed ones stay (03 C.18.1); no remount, so focus stays where it is.
  const [settings, setBase] = useState(latest);
  const [form, setForm] = useState<SettingsForm>(() => formFromSettings(latest));
  if (latest.version !== settings.version) {
    setBase(latest);
    setForm(rebaseForm(form, settings, latest));
  }
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const dirty = canEdit && isDirty(form, settings);
  const issue = settingsIssue(form, settings);
  const clientError = issue?.message ?? null;
  const shown = (attempted ? clientError : null) ?? serverError;
  const invalid = (field: keyof SettingsForm) => attempted && issue?.field === field;

  // Leaving with unsaved changes asks first (03 C.17, C.18.2).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  const set = (patch: Partial<SettingsForm>) => {
    if (!canEdit) return;
    setForm((current) => ({ ...current, ...patch }));
    setServerError(null);
  };

  const onError = (error: unknown) => {
    if (!isApiError(error)) return;
    if (error.code === 'PRECONDITION_FAILED') {
      const details = SettingsConflictDetails.safeParse(error.details);
      if (details.success) client.setQueryData(settingsKeys.all, details.data.current);
      else void client.invalidateQueries({ queryKey: settingsKeys.all });
      toastBus.show({ tone: 'info', text: 'Updated elsewhere. Showing the latest.' });
    } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
      setServerError(error.message);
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
