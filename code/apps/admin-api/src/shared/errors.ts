import { formatInr, formatPayMonth } from '@vp/domain';
import { appError } from '@vp/server-core';

/** Admin error factories with their exact copy (04 §C.0.3, 13 §5.1). Status comes from the registry. */

export const unauthenticated = () =>
  appError('UNAUTHENTICATED', 'Your session ended. Sign in again.');

export const forbidden = () => appError('FORBIDDEN', "You don't have access to this.");

export const invalidCredentials = () =>
  appError('INVALID_CREDENTIALS', 'Wrong mobile number or PIN. Try again.');

export const loginLocked = (until: Date) =>
  appError('LOCKED', 'Too many tries. Wait 15 minutes and try again.', {
    until: until.toISOString(),
  });

export const rateLimited = () =>
  appError('RATE_LIMITED', 'Too many requests. Wait a minute and try again.');

/** A rule needing stored data failed on one field: same envelope as a Zod failure (04 §B.6). */
export const fieldInvalid = (field: string, message: string) =>
  appError('VALIDATION_FAILED', message, { fieldErrors: { [field]: message } });

/** Missing or malformed `If-Match` (04 §C.0.1). */
export const ifMatchRequired = () => fieldInvalid('headers.if-match', 'Refresh and try again.');

/** Stale `If-Match`: the client shows `current` (04 §C.0.1). */
export const preconditionFailed = (current: Record<string, unknown>) =>
  appError('PRECONDITION_FAILED', 'Updated elsewhere. Showing the latest.', { current });

export const wrongPin = () => appError('WRONG_PIN', 'Wrong PIN. Try again.');

export const notFound = () => appError('NOT_FOUND', 'Not found.');

/** Owner PIN reset with the setup key (spec 17 §2). A wrong key is a field error on the form. */
export const wrongSetupKey = () =>
  fieldInvalid('setupKey', 'Wrong setup key. Check it and try again.');

const OWNER_RECOVERY_MESSAGES = {
  recovery_off: 'PIN reset with a setup key is off on this server.',
  key_used: 'This setup key was already used. Make a new one on the server.',
  key_switched_off: 'Too many wrong setup keys. Make a new one on the server.',
  no_owner: 'There is no owner yet. Create one on the server.',
} as const;

/** `403` with `details.reason`, so the reset page can show what to do next. */
export const ownerRecoveryRefused = (reason: keyof typeof OWNER_RECOVERY_MESSAGES) =>
  appError('FORBIDDEN', OWNER_RECOVERY_MESSAGES[reason], { reason });

export const ownerRecoveryRateLimited = () =>
  appError('RATE_LIMITED', 'Too many tries. Wait an hour and try again.');

/** The `Idempotency-Key` copy (04 §C.0.3); `inProgress` is [Decision] copy for a rare race. */
export const IDEMPOTENCY_MESSAGES = {
  missingKey: 'Refresh and try again.',
  reused: 'This request was already sent with different details.',
  inProgress: 'This request is still being saved. Try again in a moment.',
};

export const salaryAlreadyPaid = (month: string) =>
  appError(
    'SALARY_ALREADY_PAID',
    `${formatPayMonth(month)} salary is already fully paid. Use Advance or Bonus.`,
  );

export const salaryExceedsRemaining = (leftPaise: number, month: string) =>
  appError(
    'SALARY_EXCEEDS_REMAINING',
    `Only ${formatInr(leftPaise)} of ${formatPayMonth(month)} salary is left. Pay the extra as Bonus.`,
  );

/** The Manager gets the message without the salary (04 §E.5, AB-OQ-14). */
export const advanceExceedsSalary = (salaryPaise: number | null) =>
  appError(
    'ADVANCE_EXCEEDS_SALARY',
    salaryPaise === null
      ? 'An advance can’t be more than one month’s salary.'
      : `An advance can’t be more than one month’s salary (${formatInr(salaryPaise)}).`,
  );

export const noOpenPayPeriod = () =>
  appError('NO_OPEN_PAY_PERIOD', 'Open the next pay month first.');

export const payPeriodExists = () =>
  appError('PAY_PERIOD_EXISTS', 'This pay month is already open.');

export const emiOutOfRange = () =>
  appError('EMI_OUT_OF_RANGE', 'The monthly deduction can’t be more than the advance balance.');

/** The copy depends on the form: "Add employee" (#44) or "Edit details" (#45). */
export const duplicateEmployeeMobile = (form: 'add' | 'edit') =>
  appError(
    'DUPLICATE_EMPLOYEE_MOBILE',
    form === 'add'
      ? 'This mobile number is already on the staff list.'
      : 'This mobile number belongs to another employee.',
  );

export const duplicateCashierName = () =>
  appError('DUPLICATE_CASHIER_NAME', 'An active cashier with this name already exists.');

export const duplicateAdminMobile = () =>
  appError('DUPLICATE_ADMIN_MOBILE', 'This mobile number already has a back-office login.');

export const employeeInactive = () => appError('EMPLOYEE_INACTIVE', 'This employee is inactive.');

/** The copy names the login: back-office (#84) or POS (#44, #78). */
export const employeeAlreadyHasLogin = (login: 'back-office' | 'POS') =>
  appError('EMPLOYEE_ALREADY_HAS_LOGIN', `This employee already has a ${login} login.`);

export const cannotDeactivateOwner = () =>
  appError('CANNOT_DEACTIVATE_OWNER', 'The owner account can’t be deactivated.');

/** The owner's own PIN is reset with the server command (#85, 02 §6.1). */
export const ownerPinResetRefused = () =>
  appError('VALIDATION_FAILED', 'Use the server command to reset the owner PIN.');

export const duplicateCashierPin = () =>
  appError('DUPLICATE_CASHIER_PIN', 'Pick a different PIN. Another cashier uses it.');

/** The expense form's copy (04 #60–#62) for rules that need stored data. */
export const EXPENSE_MESSAGES = {
  payrollCategory: 'Salaries and advances come in automatically from Employees & salary.',
  unknownCategory: 'Pick a category.',
  dueDate: 'Pick the due date.',
  dueBeforeDate: 'The due date can’t be before the bill date.',
  photo: 'Pick the photo again.',
  /** [Decision] (04 #67): no input is shown for it. */
  recoverableBudget: 'Staff advances are recovered from salary and have no budget.',
} as const;

export const possibleDuplicateExpense = (code: string) =>
  appError(
    'POSSIBLE_DUPLICATE_EXPENSE',
    `This looks like ${code}, already saved with the same amount and date.`,
    { duplicateOf: code },
  );

export const payrollEntryReadOnly = () =>
  appError('PAYROLL_ENTRY_READ_ONLY', EXPENSE_MESSAGES.payrollCategory);

export const expenseAlreadyPaid = () =>
  appError('EXPENSE_ALREADY_PAID', 'This bill is already paid.');

/** A bill photo that is not a JPEG or PNG, by its bytes (04 §B.11 [Confirmed copy]). */
export const fileTypeNotAllowed = () =>
  appError('FILE_TYPE_NOT_ALLOWED', 'Pick a photo (JPG or PNG)');

export const fileTooLarge = () =>
  appError('FILE_TOO_LARGE', 'This photo is too big. Pick one under 5 MB.');

/** [Decision] No `photo` file in the request, or not a multipart form at all (04 #64). */
export const photoMissing = () => fieldInvalid('photo', 'Pick a photo (JPG or PNG)');

/** A lock timeout, a second deadlock or a race on a CHECK (04 §B.6) [Decision copy]. */
export const busyRetry = () => appError('BUSY_RETRY', 'Someone else is saving this. Try again.');

export const dayAlreadyClosed = () => appError('DAY_ALREADY_CLOSED', 'This day is already closed.');

export const dayCloseReasonRequired = () =>
  appError('DAY_CLOSE_REASON_REQUIRED', 'Reason for the difference (required)');

export const duplicateTerminalName = () =>
  appError('DUPLICATE_TERMINAL_NAME', 'A counter with this name already exists.');

/** #78: the design lists only unlocked counters [Decision copy]. */
export const assignTerminalLocked = () =>
  appError('ASSIGN_TERMINAL_LOCKED', 'This counter is locked. Unlock it first.');

/** #71: an unknown or disabled cashier [Decision copy]. */
export const pickActiveCashier = () => fieldInvalid('cashierCode', 'Pick an active cashier.');

/**
 * "Price goes above MRP ₹X. Lower the margin." [Confirmed]; `productId` for batch saves. Without
 * the MRP only when the database itself refuses a race (04 §B.6) [Decision copy].
 */
export const priceAboveMrp = (mrpPaise: number | null, productId?: number) =>
  appError(
    'PRICE_ABOVE_MRP',
    mrpPaise === null
      ? 'Price goes above the MRP. Lower the margin.'
      : `Price goes above MRP ${formatInr(mrpPaise)}. Lower the margin.`,
    productId === undefined ? undefined : { productId },
  );

export const mrpBelowPrice = (pricePaise: number) =>
  appError('MRP_BELOW_PRICE', `MRP can't be below the selling price ${formatInr(pricePaise)}.`);

export const productArchived = () =>
  appError('PRODUCT_ARCHIVED', 'This product was removed from the list.');

export const productTracked = () =>
  appError('PRODUCT_TRACKED', "This item's stock is counted. Use Stock & wastage.");

/** [Decision copy, for the owner to confirm] review PR #1, F-21: "5 kg" must not become "5 pieces". */
export const productHasStock = () =>
  appError('PRODUCT_HAS_STOCK', 'Bring the stock to 0 before changing the unit.');

export const productNotTracked = () =>
  appError('PRODUCT_NOT_TRACKED', 'Turn on stock tracking for this item first.');

/** Nothing is owed, or the amount is not above 0 (04 #30 [Confirmed copy]). */
export const udhaarAmountInvalid = () => appError('UDHAAR_AMOUNT_INVALID', 'Enter an amount');

export const dayNotClosed = () => appError('DAY_NOT_CLOSED', 'This day is not closed.');
