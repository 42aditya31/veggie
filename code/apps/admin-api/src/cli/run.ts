import { parseArgs } from 'node:util';

import type { StaffService } from '@/modules/staff/staff.service';

import { createOwnerCommand } from './create-owner';
import { type CliIo, type CommandUi, createPrompter } from './prompt';
import { recoveryKeyCommand } from './recovery-key';
import { resetOwnerPinCommand } from './reset-owner-pin';

export const USAGE = `Usage:
  cli create-owner --name "<full name>" --mobile <mobile number>
  cli reset-owner-pin [--mobile <mobile number>]
  cli recovery-key

PINs are asked for on the terminal and not shown; each one is asked twice.
With piped input, give one PIN per line.
recovery-key prints a new owner setup key once, and the line to put in the environment file.
`;

export interface CliServices {
  staff: StaffService;
  close: () => Promise<void>;
}

export interface CliDeps {
  io: CliIo;
  /** Loads the environment and opens the database: only a command that runs calls it. */
  connect: () => CliServices;
}

const describeError = (e: unknown): string =>
  e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e);

/** Runs one server command (04 §B.1 `cli/`, §D.7) and returns the process exit code. */
export async function runCli(argv: readonly string[], deps: CliDeps): Promise<number> {
  const { io } = deps;
  let args;
  try {
    args = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        name: { type: 'string' },
        mobile: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    io.error.write(`✖ ${describeError(error)}\n\n${USAGE}`);
    return 1;
  }

  const { values, positionals } = args;
  const [command, ...extra] = positionals;
  if (values.help === true) {
    io.output.write(USAGE);
    return 0;
  }
  // No database and no prompts: the key is printed once and the hash goes in the env file.
  if (
    command === 'recovery-key' &&
    extra.length === 0 &&
    values.name === undefined &&
    values.mobile === undefined
  ) {
    return recoveryKeyCommand((line) => io.output.write(`${line}\n`));
  }
  const known =
    (command === 'create-owner' && extra.length === 0) ||
    (command === 'reset-owner-pin' && extra.length === 0 && values.name === undefined);
  if (!known) {
    io.error.write(
      `${command === undefined ? '' : `✖ Cannot run "${positionals.join(' ')}".\n\n`}${USAGE}`,
    );
    return 1;
  }

  const prompter = createPrompter(io);
  const ui: CommandUi = {
    prompter,
    say: (line) => io.output.write(`${line}\n`),
    fail: (line) => {
      io.error.write(`✖ ${line}\n`);
      return 1;
    },
  };
  let services: CliServices | undefined;
  try {
    services = deps.connect();
    return command === 'create-owner'
      ? await createOwnerCommand(values, services.staff, ui)
      : await resetOwnerPinCommand(values, services.staff, ui);
  } catch (error) {
    return ui.fail(describeError(error));
  } finally {
    prompter.close();
    await services?.close();
  }
}
