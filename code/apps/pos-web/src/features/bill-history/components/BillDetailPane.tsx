import { useQueryClient } from '@tanstack/react-query';
import {
  formatInr,
  formatMobile,
  formatQty,
  formatSignedInr,
  fullName,
  unitLabel,
} from '@vp/domain';
import { type BillDetail, EDIT_REASON_LABELS, EDIT_REASONS } from '@vp/pos-contracts';
import { Icon } from '@vp/ui-tokens/icons';

import { type EditDraft, useRuntime, useUiStore } from '@/features/shell';
import { paperOf, printReceipt, toReceiptModel } from '@/hardware/printer';
import { GENERIC_MESSAGE, isApiError, isNoAnswer } from '@/shared/api/api-error';
import { ensureDeviceConfig } from '@/shared/api/queries';
import { reprint } from '@/shared/api/reprint';
import { formatTime } from '@/shared/lib/format';
import { Spinner } from '@/shared/ui/Spinner';

import { type Me, predictedApproval, saveEdit } from '../api/save-edit';
import { approvalReasonText, approverList } from '../lib/approver-text';
import { deltaCard, editCard, paymentLine, saveLabel } from '../lib/bill-labels';
import { defaultSettlement, stepQty } from '../lib/edit-draft';
import { editPreview } from '../lib/edit-preview';
import styles from './BillHistory.module.css';

const STATUS = { completed: 'Completed', edited: 'Edited', voided: 'Voided' } as const;
const MODE = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' } as const;
const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '⌫'] as const;

/** Reprint (05 §C.8.4): the server records it first; a DUPLICATE prints only after its 201. */
export async function reprintFromHistory(
  qc: ReturnType<typeof useQueryClient>,
  billNo: string,
  reportFailure: () => void,
) {
  const ui = useUiStore.getState;
  try {
    const bill = await reprint(billNo);
    const device = await ensureDeviceConfig(qc);
    const result = await printReceipt({
      model: toReceiptModel(bill, device, { duplicate: true }),
      paper: paperOf(device),
      purpose: 'reprint',
    });
    ui().toast(
      result.ok
        ? `Reprinted ${billNo} · marked DUPLICATE`
        : 'Printer not found. Check the printer and try again.',
    );
  } catch (error) {
    if (isApiError(error) && error.code === 'NOT_FOUND') ui().toast('Bill not found');
    else if (isNoAnswer(error)) reportFailure();
    else ui().toast(isApiError(error) ? error.message : GENERIC_MESSAGE);
  }
}

export function canEdit(bill: BillDetail): boolean {
  return bill.status !== 'voided';
}

/** The detail column (05 §C.8.3–C.8.7). */
export function BillDetailPane({
  bill,
  me,
  draft,
  loading,
}: {
  bill: BillDetail | undefined;
  me: Me | undefined;
  draft: EditDraft | null;
  loading: boolean;
}) {
  const qc = useQueryClient();
  const { connectivity } = useRuntime();
  const ui = useUiStore.getState;

  if (bill === undefined || me === undefined) {
    return (
      <section className={styles.detailCard} aria-label="Bill">
        <div className={styles.detailHead}>
          <span className={styles.mono}>{loading ? '' : 'No bill selected'}</span>
          <span className={styles.total}>{loading ? '' : '₹0'}</span>
        </div>
        <div className={styles.detailBody}>
          {loading && (
            <div className={styles.more}>
              <Spinner />
            </div>
          )}
        </div>
        <div className={styles.foot}>
          <button type="button" className={styles.primaryOff} disabled>
            Edit bill
          </button>
        </div>
      </section>
    );
  }

  const meta = [
    formatTime(bill.createdAt),
    `${bill.cashier.shortName} (${bill.cashier.code})`,
    bill.terminal.name,
    bill.customer.name,
    ...(bill.customer.mobile === null ? [] : [formatMobile(bill.customer.mobile)]),
  ].join(' · ');

  return (
    <section className={styles.detailCard} aria-label={`Bill ${bill.billNo}`}>
      <div className={styles.detailHead}>
        <div className={styles.headRow}>
          <span className={styles.mono}>{bill.billNo}</span>
          <span
            className={
              bill.status === 'voided'
                ? styles.chipVoided
                : bill.status === 'edited'
                  ? styles.chipEdited
                  : styles.chipDone
            }
          >
            {STATUS[bill.status]}
          </span>
          <span className={styles.grow} />
          <span className={styles.rev}>Rev {bill.rev}</span>
        </div>
        <span className={styles.meta}>{meta}</span>
        <div className={styles.totalRow}>
          <span className={styles.total}>{formatInr(bill.totalPaise)}</span>
          {bill.originalTotalPaise !== null && (
            <span className={styles.was}>{formatInr(bill.originalTotalPaise)}</span>
          )}
          <span className={styles.payLine}>{paymentLine(bill.payments.net)}</span>
        </div>
      </div>
      <div className={styles.detailBody}>
        {draft === null ? <ViewBody bill={bill} /> : <EditBody bill={bill} me={me} draft={draft} />}
      </div>
      <div className={styles.foot}>
        {draft === null ? (
          <>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => void reprintFromHistory(qc, bill.billNo, connectivity.reportFailure)}
            >
              <span className={styles.icon}>
                <Icon name="printer" />
              </span>
              Reprint
            </button>
            <button
              type="button"
              className={canEdit(bill) ? styles.primary : styles.primaryOff}
              disabled={!canEdit(bill)}
              aria-keyshortcuts="E"
              onClick={() => {
                ui().startEdit({ billNo: bill.billNo, rev: bill.rev });
              }}
            >
              {!canEdit(bill)
                ? 'Voided · cannot edit'
                : bill.cashier.code !== me.code && me.role !== 'manager'
                  ? 'Edit bill · manager PIN'
                  : 'Edit bill'}
              {canEdit(bill) && <span className={styles.key}>E</span>}
            </button>
          </>
        ) : (
          <EditFooter bill={bill} me={me} draft={draft} />
        )}
      </div>
    </section>
  );
}

function ViewBody({ bill }: { bill: BillDetail }) {
  return (
    <>
      {bill.lines.map((l) => (
        <div key={l.lineNo} className={styles.line}>
          <span className={styles.lineName}>
            <span className={styles.name}>{fullName(l.name, l.nameHi)}</span>
            <span className={styles.rate}>
              {formatInr(l.unitPricePaise)} / {unitLabel(l.unit)}
            </span>
          </span>
          <span className={styles.qty}>{formatQty(l.unit, l.qtyMilli)}</span>
          <span className={styles.lineAmount}>{formatInr(l.amountPaise, { decimals: 2 })}</span>
        </div>
      ))}
      {bill.status === 'voided' && (
        <div className={styles.voidMsg}>All items were returned. This bill is void.</div>
      )}
      <div className={styles.totals}>
        <div className={styles.totalsRow}>
          <span>Items {bill.itemCount}</span>
          <span>{formatInr(bill.subtotalPaise, { decimals: 2 })}</span>
        </div>
        <div className={styles.totalsMuted}>
          <span>Round off</span>
          <span>{formatSignedInr(bill.roundOffPaise, { decimals: 2 })}</span>
        </div>
      </div>
      {bill.edits.length > 0 && (
        <div className={styles.history}>
          <span className={styles.overline}>Edit history</span>
          {bill.edits.map((e) => {
            const c = editCard(e);
            return (
              <div key={e.toRev} className={styles.historyCard}>
                <div className={styles.historyTop}>
                  <span>{c.title}</span>
                  <span className={styles.nowrap}>{c.change}</span>
                </div>
                <span className={styles.historyWhat}>{c.what}</span>
                <span
                  className={
                    c.tone === 'refund'
                      ? styles.moneyRefund
                      : c.tone === 'collect'
                        ? styles.moneyCollect
                        : styles.moneyNone
                  }
                >
                  {c.money}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function EditBody({ bill, me, draft }: { bill: BillDetail; me: Me; draft: EditDraft }) {
  const ui = useUiStore.getState;
  const preview = editPreview(bill, draft.qtyByLine);
  const card = deltaCard(preview);
  const predicted = predictedApproval(bill, draft, me);
  const pinShown = preview.changed && (predicted !== null || draft.approval !== null);
  const reasonText =
    draft.approval?.reasonText ??
    (predicted === null
      ? ''
      : approvalReasonText(predicted, bill.cashier.shortName, me.limitPaise));
  const names = approverList(draft.approval?.approverNames ?? me.approverNames);
  const own = bill.cashier.code === me.code || me.role === 'manager';
  const setQty = (lineNo: number, qty: number) => {
    ui().patchDraft({ qtyByLine: { ...draft.qtyByLine, [lineNo]: qty }, pinMessage: null });
  };
  const settlement = draft.settlementMode ?? defaultSettlement(bill);
  const modes: ('cash' | 'upi' | 'credit')[] = bill.hasCredit
    ? ['cash', 'upi', 'credit']
    : ['cash', 'upi'];

  return (
    <>
      <div className={styles.note}>
        <span className={styles.noteIcon}>
          <Icon name="info" />
        </span>
        {own
          ? 'Change quantities or remove items. Stock, sales and the back office update when you save.'
          : `Billed by ${bill.cashier.shortName} on ${bill.terminal.name}. A manager PIN is needed to save.`}
      </div>
      {preview.lines.map((p) => {
        const l = p.line;
        const sub = p.removed
          ? `Removed · was ${formatQty(l.unit, l.qtyMilli)}`
          : p.changed
            ? `Was ${formatQty(l.unit, l.qtyMilli)} · ${formatInr(l.unitPricePaise)} / ${unitLabel(l.unit)}`
            : `${formatInr(l.unitPricePaise)} / ${unitLabel(l.unit)}`;
        return (
          <div
            key={l.lineNo}
            className={
              p.removed ? styles.editLineGone : p.changed ? styles.editLineChanged : styles.editLine
            }
          >
            <span className={p.removed ? styles.lineNameGone : styles.lineName}>
              <span className={styles.name}>{fullName(l.name, l.nameHi)}</span>
              <span className={p.changed ? styles.subChanged : styles.rate}>{sub}</span>
            </span>
            {p.removed ? (
              <button
                type="button"
                className={styles.undo}
                onClick={() => {
                  setQty(l.lineNo, l.qtyMilli);
                }}
              >
                <span className={styles.icon}>
                  <Icon name="refresh" />
                </span>
                Undo
              </button>
            ) : (
              <span className={styles.stepper}>
                <button
                  type="button"
                  className={styles.step}
                  aria-label="Less"
                  onClick={() => {
                    setQty(l.lineNo, stepQty(p.newQtyMilli, l.unit, -1));
                  }}
                >
                  <Icon name="minus" />
                </button>
                <span className={styles.stepQty}>{formatQty(l.unit, p.newQtyMilli)}</span>
                <button
                  type="button"
                  className={styles.step}
                  aria-label="More"
                  onClick={() => {
                    setQty(l.lineNo, stepQty(p.newQtyMilli, l.unit, 1));
                  }}
                >
                  <Icon name="plus" />
                </button>
              </span>
            )}
            <span className={styles.editAmountWrap}>
              <span className={p.removed ? styles.editAmountGone : styles.editAmount}>
                {formatInr(p.removed ? l.amountPaise : p.amountPaise, { decimals: 2 })}
              </span>
              {!p.removed && (
                <button
                  type="button"
                  className={styles.removeItem}
                  aria-label="Remove item"
                  onClick={() => {
                    setQty(l.lineNo, 0);
                  }}
                >
                  <Icon name="x" />
                </button>
              )}
            </span>
          </div>
        );
      })}
      <div className={styles.editTools}>
        <div
          className={
            card.tone === 'refund'
              ? styles.deltaRefund
              : card.tone === 'collect'
                ? styles.deltaCollect
                : styles.deltaNone
          }
          aria-live="polite"
        >
          <span className={styles.deltaText}>
            <span className={styles.deltaLabel}>{card.label}</span>
            <span className={styles.deltaSub}>{card.sub}</span>
          </span>
          <span className={styles.deltaAmount}>{formatInr(Math.abs(preview.deltaPaise))}</span>
        </div>
        {preview.changed && preview.deltaPaise !== 0 && (
          <div className={styles.group}>
            <span className={styles.groupTitle}>
              {preview.deltaPaise < 0 ? 'Refund by' : 'Collect by'}
            </span>
            <div className={styles.chipsRow}>
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={settlement === m}
                  className={settlement === m ? styles.modeOn : styles.modeOff}
                  onClick={() => {
                    ui().patchDraft({ settlementMode: m === 'credit' ? null : m });
                  }}
                >
                  <span className={styles.icon}>
                    <Icon name={m === 'cash' ? 'cash' : m === 'upi' ? 'upi' : 'udhaar'} />
                  </span>
                  {MODE[m]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={styles.group}>
          <span className={styles.groupTitle}>Reason</span>
          <div className={styles.reasons}>
            {EDIT_REASONS.map((r, i) => (
              <button
                key={r}
                type="button"
                aria-pressed={draft.reason === r}
                className={draft.reason === r ? styles.reasonOn : styles.reasonOff}
                onClick={() => {
                  ui().patchDraft({ reason: r });
                }}
              >
                {EDIT_REASON_LABELS[i]}
              </button>
            ))}
          </div>
        </div>
        {pinShown && <PinBlock draft={draft} reasonText={reasonText} names={names} />}
      </div>
    </>
  );
}

function PinBlock({
  draft,
  reasonText,
  names,
}: {
  draft: EditDraft;
  reasonText: string;
  names: string;
}) {
  const ui = useUiStore.getState;
  const press = (k: (typeof PIN_KEYS)[number]) => {
    ui().patchDraft({
      pin: k === '⌫' ? draft.pin.slice(0, -1) : (draft.pin + k).slice(0, 4),
      pinMessage: null,
    });
  };
  return (
    <div
      key={draft.pinShake}
      className={draft.pinShake > 0 ? styles.pinShake : styles.pin}
      data-pin-block
    >
      <div className={styles.pinHead}>
        <span className={styles.noteIcon}>
          <Icon name="lock" />
        </span>
        <span className={styles.pinTitles}>
          <span className={styles.pinTitle}>Manager PIN needed</span>
          <span className={styles.pinWhy}>
            {reasonText}. Ask {names}.
          </span>
        </span>
        <span
          className={styles.pinDots}
          role="img"
          aria-label={`Manager PIN, ${String(draft.pin.length)} of 4 digits`}
        >
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={i < draft.pin.length ? styles.pinDotOn : styles.pinDotOff} />
          ))}
        </span>
      </div>
      <div className={styles.pinKeys}>
        {PIN_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className={styles.pinKey}
            aria-label={k === '⌫' ? 'Delete last digit' : k}
            onClick={() => {
              press(k);
            }}
          >
            {k === '⌫' ? <Icon name="backspace" /> : k}
          </button>
        ))}
      </div>
      {draft.pinMessage !== null && (
        <span
          className={draft.pinMessage.tone === 'error' ? styles.pinMsgError : styles.pinMsg}
          role="alert"
        >
          {draft.pinMessage.text}
        </span>
      )}
    </div>
  );
}

function EditFooter({ bill, me, draft }: { bill: BillDetail; me: Me; draft: EditDraft }) {
  const qc = useQueryClient();
  const { connectivity } = useRuntime();
  const preview = editPreview(bill, draft.qtyByLine);
  return (
    <>
      <button
        type="button"
        className={styles.secondary}
        disabled={draft.saving}
        onClick={() => {
          useUiStore.getState().cancelEdit();
        }}
      >
        Cancel
      </button>
      <button
        type="button"
        className={
          !preview.changed ? styles.primaryOff : preview.isVoid ? styles.danger : styles.primary
        }
        disabled={!preview.changed || draft.saving}
        aria-busy={draft.saving || undefined}
        aria-keyshortcuts="Enter"
        onClick={() => void saveEdit({ qc, connectivity, bill, me })}
      >
        {draft.saving ? (
          <Spinner />
        ) : (
          <>
            {saveLabel(preview)} <span className={styles.key}>Enter</span>
          </>
        )}
      </button>
    </>
  );
}
