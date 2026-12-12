import type {
  DayCloseResponse,
  Denominations,
  DifferenceReason,
  UpiReceiptsResponse,
} from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { useMeQuery } from '@/features/auth';
import { isApiError, useIdempotencyKey } from '@/shared/api';
import { parseAmountInput } from '@/shared/lib/format';
import { formatClock } from '@/shared/lib/labels';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import {
  Button,
  ChipGroup,
  ErrorState,
  Modal,
  Notice,
  Skeleton,
  StatCard,
  TextField,
  toastBus,
} from '@/shared/ui';

import { useApproveDayClose, useReopenDay } from '../api/mutations';
import { useDayCloseQuery, usePaymentsSummaryQuery, useUpiReceiptsQuery } from '../api/queries';
import styles from '../components/Payments.module.css';
import {
  canApprove,
  closedBanner,
  countTotals,
  DENOMINATIONS,
  differenceBanner,
  EMPTY_COUNTS,
  expectedRows,
  parseCount,
  paymentKpis,
  REASON_OPTIONS,
} from '../model/day-close';

const REASON_REQUIRED = 'Reason for the difference (required)';

/** A float of ₹0 is allowed; anything else uses the payments amount rules. */
const parseFloatInput = (text: string): number | null =>
  /^\s*₹?\s*0+(\.0+)?\s*$/.test(text) ? 0 : parseAmountInput(text);

/** `/payments` (03 C.11): today's business date only (AF-OQ-8). Both roles count and approve. */
export default function PaymentsPage(): ReactElement | null {
  const me = useMeQuery().data;
  const today = useBusinessDate();
  const summary = usePaymentsSummaryQuery(today);
  const day = useDayCloseQuery(today);
  if (me === undefined) return null;
  const canReopen = me.permissions.includes('day_close:reopen');

  let body: ReactElement;
  if (day.isError && !day.data) {
    body = (
      <ErrorState
        onRetry={() => void day.refetch()}
        requestId={isApiError(day.error) ? day.error.requestId : null}
      />
    );
  } else if (day.data === undefined) {
    body = <Skeleton width="100%" height={560} />;
  } else {
    // A new close (or reopen) resets the editable count: key it to the server state.
    body = (
      <DayCloseView
        key={`${day.data.businessDate}:${day.data.status}:${day.data.close?.approvedAt ?? ''}`}
        day={day.data}
        today={today}
        canReopen={canReopen}
      />
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.kpis}>
        {summary.isError && !summary.data ? (
          <ErrorState
            onRetry={() => void summary.refetch()}
            requestId={isApiError(summary.error) ? summary.error.requestId : null}
          />
        ) : summary.data === undefined ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={104} />)
        ) : (
          paymentKpis(summary.data).map((k) => (
            <StatCard key={k.label} label={k.label} value={k.value} sub={k.sub} tone={k.tone} />
          ))
        )}
      </div>
      {body}
    </div>
  );
}

function DayCloseView({
  day,
  today,
  canReopen,
}: {
  day: DayCloseResponse;
  today: string;
  canReopen: boolean;
}): ReactElement {
  const stored = day.close;
  const closed = day.status === 'closed' && stored !== null;
  // Reopened: counts become editable, prefilled with the stored figures (fixes the sticky chip).
  const [counts, setCounts] = useState<Denominations>(stored?.denominations ?? EMPTY_COUNTS);
  const [floatText, setFloatText] = useState(
    formatInr(stored?.openingFloatPaise ?? day.suggestedOpeningFloatPaise).replace('₹', ''),
  );
  const [reason, setReason] = useState<DifferenceReason | null>(null);
  const [reasonError, setReasonError] = useState(false);
  const [reopening, setReopening] = useState(false);
  const approve = useApproveDayClose();
  const idem = useIdempotencyKey();

  const floatPaise = parseFloatInput(floatText);
  const totals = countTotals(counts);
  const liveExpected = (floatPaise ?? 0) + day.expected.expectedExcludingFloatPaise;
  const expectedPaise = closed ? stored.expectedCashPaise : liveExpected;
  const countedPaise = closed ? stored.countedCashPaise : totals.countedPaise;
  const difference = countedPaise - expectedPaise;
  const banner = differenceBanner(countedPaise, expectedPaise);
  const ready = floatPaise !== null && canApprove(difference, reason);

  const setCount = (key: keyof Denominations, value: number) => {
    setCounts((c) => ({ ...c, [key]: parseCount(String(value)) }));
  };

  const onApprove = () => {
    if (!ready || approve.isPending) return;
    const body = {
      businessDate: day.businessDate,
      openingFloatPaise: floatPaise,
      denominations: counts,
      // A chosen reason is sent only while the difference is not 0 [Decision].
      ...(difference !== 0 && reason !== null ? { differenceReason: reason } : {}),
    };
    approve.mutate(
      { body, key: idem.keyFor(body) },
      {
        onSuccess: () => {
          idem.reset();
          toastBus.show({ tone: 'success', text: 'Day closed' });
        },
        onError: (error) => {
          if (!isApiError(error)) return;
          if (error.code === 'DAY_CLOSE_REASON_REQUIRED') setReasonError(true);
          else if (error.status < 500 && error.code !== 'NETWORK') {
            toastBus.show({ tone: 'error', text: error.message });
          }
        },
      },
    );
  };

  const reopenedAt = stored?.reopenedAt ?? null;
  const reopenedBy = stored?.reopenedBy ?? null;
  const bannerText = closed ? closedBanner(stored, day.businessDate) : null;
  const disabled = closed;

  return (
    <>
      {bannerText === null ? null : (
        <div className={styles.banner}>
          <span
            className={`${styles.bannerIcon} ${bannerText.perfect ? styles.bannerPerfect : styles.bannerDone}`}
            aria-hidden="true"
          >
            <Icon name={bannerText.perfect ? 'star' : 'check'} />
          </span>
          <span className={styles.bannerText}>
            <span className={styles.bannerTitle}>{bannerText.title}</span>
            <span className={styles.bannerSub}>{bannerText.sub}</span>
          </span>
          {canReopen ? (
            <Button
              variant="secondary"
              onClick={() => {
                setReopening(true);
              }}
            >
              Reopen · owner only
            </Button>
          ) : null}
        </div>
      )}
      {closed && liveExpected !== stored.expectedCashPaise && floatPaise !== null ? (
        <Notice tone="info">
          Sales after the close changed expected cash to {formatInr(liveExpected)}.
        </Notice>
      ) : null}
      {day.status === 'reopened' && reopenedBy !== null && reopenedAt !== null ? (
        <Notice tone="info">
          Reopened by {reopenedBy.name} at {formatClock(reopenedAt)}. Count and approve again.
        </Notice>
      ) : null}
      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby="drawer-title">
          <div className={styles.cardHead}>
            <h2 id="drawer-title" className={styles.cardTitle}>
              Count the cash drawer
            </h2>
            <span className={styles.cardSub}>All counters · {formatDate(day.businessDate)}</span>
          </div>
          {DENOMINATIONS.map((d) => {
            const n = counts[d.key];
            return (
              <div key={d.key} className={styles.denom}>
                <span className={styles.denomLabel}>
                  ₹{d.rupees}
                  <span className={d.kind === 'note' ? styles.note : styles.coin}>
                    {d.kind === 'note' ? 'Note' : 'Coin'}
                  </span>
                </span>
                <span className={styles.stepper}>
                  <button
                    type="button"
                    className={styles.stepButton}
                    aria-label="Less"
                    disabled={disabled || n === 0}
                    onClick={() => {
                      setCount(d.key, n - 1);
                    }}
                  >
                    <Icon name="minus" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    className={styles.stepInput}
                    aria-label={`₹${String(d.rupees)} count`}
                    // A string, so React rewrites "0120" to "120": with a number it treats
                    // "0120" as equal to 120 and leaves the leading 0 on screen.
                    value={String(n)}
                    disabled={disabled}
                    onChange={(event) => {
                      setCounts((c) => ({ ...c, [d.key]: parseCount(event.target.value) }));
                    }}
                  />
                  <button
                    type="button"
                    className={styles.stepButton}
                    aria-label="More"
                    disabled={disabled}
                    onClick={() => {
                      setCount(d.key, n + 1);
                    }}
                  >
                    <Icon name="plus" />
                  </button>
                </span>
                <span className={styles.rowTotal}>{formatInr(n * d.rupees * 100)}</span>
              </div>
            );
          })}
          <div className={styles.subtotals}>
            <span>Notes {formatInr(totals.notesPaise)}</span>
            <span>Coins {formatInr(totals.coinsPaise)}</span>
          </div>
          <div className={styles.counted}>
            <span className={styles.countedLabel}>Counted cash</span>
            <span className={styles.countedValue}>{formatInr(totals.countedPaise)}</span>
          </div>
        </section>

        <div className={styles.stack}>
          <section className={styles.card} aria-labelledby="expected-title">
            <div className={styles.expected}>
              <h2 id="expected-title" className={styles.cardTitle}>
                Expected vs counted
              </h2>
              <TextField
                label="Opening float"
                affix="₹"
                inputMode="decimal"
                value={floatText}
                disabled={disabled}
                error={floatPaise === null}
                onChange={(event) => {
                  setFloatText(event.target.value);
                }}
              />
              <div className={styles.boxes}>
                <div className={styles.box}>
                  <span className={styles.boxLabel}>Expected cash</span>
                  <span className={styles.boxValue}>{formatInr(expectedPaise)}</span>
                  <span className={styles.boxLabel}>
                    Opening {formatInr(closed ? stored.openingFloatPaise : (floatPaise ?? 0))} +
                    cash sales − refunds
                  </span>
                </div>
                <div className={styles.box}>
                  <span className={styles.boxLabel}>Counted</span>
                  <span className={styles.boxValue}>{formatInr(countedPaise)}</span>
                  <span className={styles.boxLabel}>From the drawer count</span>
                </div>
              </div>
              <details className={styles.breakdown}>
                <summary>How it&apos;s worked out</summary>
                {expectedRows(
                  day.expected,
                  closed ? stored.openingFloatPaise : (floatPaise ?? 0),
                ).map((r) => (
                  <div key={r.label} className={styles.breakdownRow}>
                    <span>{r.label}</span>
                    <span>{r.value}</span>
                  </div>
                ))}
              </details>
              <div
                className={`${styles.diff} ${
                  banner.tone === 'success'
                    ? styles.diffSuccess
                    : banner.tone === 'amber'
                      ? styles.diffAmber
                      : styles.diffInfo
                }`}
              >
                <span
                  className={banner.tone === 'success' ? styles.perfectIcon : styles.diffIcon}
                  aria-hidden="true"
                >
                  <Icon name={banner.tone === 'success' ? 'star' : 'alert'} />
                </span>
                {banner.text}
              </div>
              {closed ? null : (
                <>
                  {difference === 0 ? null : (
                    <div className={styles.reasons}>
                      <span className={styles.fieldLabel}>{REASON_REQUIRED}</span>
                      <ChipGroup<DifferenceReason | null>
                        label={REASON_REQUIRED}
                        value={reason}
                        onChange={(value) => {
                          setReason(value);
                          setReasonError(false);
                        }}
                        options={REASON_OPTIONS}
                      />
                      {reasonError ? (
                        <p className={styles.error} role="alert">
                          {REASON_REQUIRED}
                        </p>
                      ) : null}
                    </div>
                  )}
                  <Button
                    size={48}
                    disabled={!ready}
                    loading={approve.isPending}
                    onClick={onApprove}
                  >
                    Approve day close
                  </Button>
                </>
              )}
            </div>
          </section>
          <UpiCard date={today} />
        </div>
      </div>
      {reopening ? (
        <ReopenDialog
          date={day.businessDate}
          onClose={() => {
            setReopening(false);
          }}
        />
      ) : null}
    </>
  );
}

/** "UPI received today" (#35): ticks are local only, never required (AB-OQ-23). */
function UpiCard({ date }: { date: string }): ReactElement {
  const upi = useUpiReceiptsQuery(date);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const items: UpiReceiptsResponse['items'] = upi.data?.items ?? [];
  const keyOf = (u: UpiReceiptsResponse['items'][number]) => `${u.billNo}:${u.at}`;
  const matched = items.filter((u) => ticked.has(keyOf(u))).length;
  return (
    <section className={styles.card} aria-labelledby="upi-title">
      <div className={styles.cardHead}>
        <h2 id="upi-title" className={styles.cardTitle}>
          UPI received today
        </h2>
        {upi.data === undefined ? null : (
          <span className={styles.matched}>
            {matched} of {items.length} matched with the bank app
          </span>
        )}
      </div>
      {upi.isError && !upi.data ? (
        <ErrorState
          onRetry={() => void upi.refetch()}
          requestId={isApiError(upi.error) ? upi.error.requestId : null}
        />
      ) : upi.data === undefined ? (
        <div className={styles.upiEmpty}>
          <Skeleton width="100%" height={40} />
        </div>
      ) : items.length === 0 ? (
        <div className={styles.upiEmpty}>No UPI payments yet today.</div>
      ) : (
        items.map((u) => {
          const key = keyOf(u);
          return (
            <label key={key} className={styles.upiRow}>
              <input
                type="checkbox"
                className={styles.upiCheck}
                checked={ticked.has(key)}
                aria-label={`${u.billNo} ${formatInr(u.amountPaise)}`}
                onChange={() => {
                  setTicked((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                }}
              />
              <span className={styles.upiRef}>
                {u.billNo}
                {u.direction === 'collect' ? (
                  <span className={styles.upiTag}>Collected on edit</span>
                ) : null}
              </span>
              <span className={styles.upiTime}>{formatClock(u.at)}</span>
              <span className={styles.upiAmount}>{formatInr(u.amountPaise)}</span>
            </label>
          );
        })
      )}
    </section>
  );
}

/** "Reopen {DD-MM-YYYY}?" with an optional reason (03 C.18.2). */
function ReopenDialog({ date, onClose }: { date: string; onClose: () => void }): ReactElement {
  const reopen = useReopenDay();
  const [reason, setReason] = useState('');
  const onReopen = () => {
    if (reopen.isPending) return;
    reopen.mutate(
      { date, reason: reason.trim() },
      {
        onSuccess: () => {
          toastBus.show({ tone: 'success', text: 'Day reopened' });
          onClose();
        },
        onError: (error) => {
          if (isApiError(error) && error.status < 500 && error.code !== 'NETWORK') {
            toastBus.show({ tone: 'error', text: error.message });
            onClose();
          }
        },
      },
    );
  };
  return (
    <Modal title={`Reopen ${formatDate(date)}?`} width={480} onClose={onClose}>
      <div className={styles.modalBody}>
        <p className={styles.modalText}>
          The close is undone so the cash can be counted and approved again.
        </p>
        <TextField
          label="Reason (optional)"
          maxLength={120}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        <div className={styles.actions}>
          <Button variant="secondary" size={44} onClick={onClose}>
            Cancel
          </Button>
          <Button size={44} loading={reopen.isPending} onClick={onReopen}>
            Reopen
          </Button>
        </div>
      </div>
    </Modal>
  );
}
