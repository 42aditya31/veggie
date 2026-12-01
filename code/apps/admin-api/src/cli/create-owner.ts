import { randomUUID } from 'node:crypto';

import type { CreateOwnerResult, StaffService } from '@/modules/staff/staff.service';
import { maskMobile } from '@/shared/mask';

import {
  APPROVAL_PIN_QUESTION,
  FullName,
  MOBILE_HINT,
  MobileNumberInput,
  ownerPinQuestion,
} from './inputs';
import { askNewPin, type CommandUi } from './prompt';

type Refusal = Extract<CreateOwnerResult, { ok: false }>['reason'];

const REFUSALS: Record<Refusal, string> = {
  settings_missing:
    'The required seed has not run. From code/: pnpm --filter @vp/database seed:required',
  owner_exists: 'An active owner already exists. To give the owner a new PIN, run reset-owner-pin.',
  mobile_taken: 'This mobile number already has a back-office login.',
  approval_pin_taken: 'Pick a different PIN. Another cashier uses it.',
};

/**
 * `cli create-owner --name … --mobile …`: the first back-office login, once per install (04 §D.7,
 * 14 §8). Details are checked before any PIN is asked; nothing is written until the end.
 */
export async function createOwnerCommand(
  flags: { name?: string | undefined; mobile?: string | undefined },
  staff: StaffService,
  ui: CommandUi,
): Promise<number> {
  const name = FullName.safeParse(flags.name ?? '');
  if (!name.success) return ui.fail('Enter the full name. Use --name "<full name>".');
  const mobile = MobileNumberInput.safeParse(flags.mobile ?? '');
  if (!mobile.success) return ui.fail(MOBILE_HINT);

  const blocker = await staff.createOwnerBlocker(mobile.data);
  if (blocker) return ui.fail(REFUSALS[blocker]);

  const pin = await askNewPin(
    ui.prompter,
    ownerPinQuestion('Owner PIN (6 digits): ', 'Type the owner PIN again: '),
  );
  if (!pin.ok) return ui.fail(pin.message);
  const approvalPin = await askNewPin(ui.prompter, APPROVAL_PIN_QUESTION);
  if (!approvalPin.ok) return ui.fail(approvalPin.message);

  const result = await staff.createOwner(
    { name: name.data, mobile: mobile.data, pin: pin.pin, approvalPin: approvalPin.pin },
    randomUUID(),
  );
  if (!result.ok) return ui.fail(REFUSALS[result.reason]);
  ui.say(
    `✔ Owner ${result.owner.name} (${maskMobile(result.owner.mobile)}) created. ` +
      'Sign in to the back office with this mobile number and PIN.',
  );
  return 0;
}
