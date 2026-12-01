import { randomUUID } from 'node:crypto';

import type { StaffService } from '@/modules/staff/staff.service';
import { maskMobile } from '@/shared/mask';

import { MOBILE_HINT, MobileNumberInput, ownerPinQuestion } from './inputs';
import { askNewPin, type CommandUi } from './prompt';

const sessionsEnded = (count: number): string =>
  count === 0
    ? 'No one was signed in.'
    : count === 1
      ? '1 signed-in session was ended.'
      : `${String(count)} signed-in sessions were ended.`;

/**
 * `cli reset-owner-pin [--mobile …]`: a new PIN for the owner, who cannot reset their own PIN in
 * the back office (02 §6.1, 04 #85). Without `--mobile` it is the one active owner (12 §9).
 */
export async function resetOwnerPinCommand(
  flags: { mobile?: string | undefined },
  staff: StaffService,
  ui: CommandUi,
): Promise<number> {
  let mobile: string | undefined;
  if (flags.mobile !== undefined) {
    const parsed = MobileNumberInput.safeParse(flags.mobile);
    if (!parsed.success) return ui.fail(MOBILE_HINT);
    mobile = parsed.data;
  }

  const owner = await staff.findActiveOwner(mobile);
  if (!owner) {
    return ui.fail(
      mobile === undefined
        ? 'There is no active owner. Create one with create-owner.'
        : `No active owner has the mobile number ${maskMobile(mobile)}.`,
    );
  }

  ui.say(`Setting a new PIN for ${owner.name} (${maskMobile(owner.mobile)}).`);
  const pin = await askNewPin(
    ui.prompter,
    ownerPinQuestion('New owner PIN (6 digits): ', 'Type the new PIN again: '),
  );
  if (!pin.ok) return ui.fail(pin.message);

  const result = await staff.resetOwnerPin(owner.id, pin.pin, randomUUID());
  if (!result.ok) return ui.fail('The owner account changed while the command ran. Run it again.');
  ui.say(
    `✔ New PIN set. ${sessionsEnded(result.revokedSessions)} ` +
      'Failed tries and the sign-in lock were cleared.',
  );
  return 0;
}
