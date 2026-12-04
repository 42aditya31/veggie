import { createInterface } from 'node:readline';

/** Where a command reads and writes: the process's streams, or stand-ins in tests. */
export interface CliIo {
  input: NodeJS.ReadableStream & { isTTY?: boolean; setRawMode?: (mode: boolean) => unknown };
  output: NodeJS.WritableStream;
  error: NodeJS.WritableStream;
}

/** The person stopped the command, or the piped input ran out. */
export class CliInputError extends Error {}

export interface Prompter {
  /** Asks for a secret: not shown on a terminal; one line of piped input otherwise. */
  secret(question: string): Promise<string>;
  close(): void;
}

/** What a command uses to talk to the person running it. */
export interface CommandUi {
  prompter: Prompter;
  say(line: string): void;
  /** Prints why the command stopped and returns the failure exit code. */
  fail(line: string): number;
}

const ENTER = new Set(['\r', '\n']);
const BACKSPACE = new Set(['\u007f', '\b']);
/** Ctrl+C and Ctrl+D. */
const CANCEL = new Set(['\u0003', '\u0004']);

/** Reads keystrokes in raw mode, so the terminal shows nothing while a PIN is typed. */
function terminalPrompter(io: CliIo, setRawMode: (mode: boolean) => void): Prompter {
  return {
    secret: (question) =>
      new Promise((resolve, reject) => {
        let value = '';
        const finish = (error?: CliInputError) => {
          io.input.removeListener('data', onData);
          setRawMode(false);
          io.input.pause();
          io.output.write('\n');
          if (error) reject(error);
          else resolve(value);
        };
        const onData = (chunk: Buffer | string) => {
          for (const char of chunk.toString()) {
            if (ENTER.has(char)) {
              finish();
              return;
            }
            if (CANCEL.has(char)) {
              finish(new CliInputError('Cancelled.'));
              return;
            }
            value = BACKSPACE.has(char) ? value.slice(0, -1) : value + char;
          }
        };
        io.output.write(question);
        setRawMode(true);
        io.input.on('data', onData);
        io.input.resume();
      }),
    close: () => {
      io.input.pause();
    },
  };
}

/** Takes one line per question from piped input (scripts, tests). */
function linePrompter(io: CliIo): Prompter {
  const lines = createInterface({ input: io.input, terminal: false });
  const next = lines[Symbol.asyncIterator]();
  return {
    async secret(question) {
      io.output.write(question);
      const line = await next.next();
      io.output.write('\n');
      if (line.done === true) {
        throw new CliInputError('The input ended before every PIN was given (one per line).');
      }
      return line.value.trim();
    },
    close: () => {
      lines.close();
    },
  };
}

export function createPrompter(io: CliIo): Prompter {
  const { input } = io;
  if (input.isTTY === true && input.setRawMode) {
    return terminalPrompter(io, (mode) => input.setRawMode?.(mode));
  }
  return linePrompter(io);
}

export interface NewPinQuestion {
  first: string;
  again: string;
  pattern: RegExp;
  invalid: string;
}

export type NewPinAnswer = { ok: true; pin: string } | { ok: false; message: string };

/** Asks for a new PIN twice, without showing it (04 §D.7). */
export async function askNewPin(prompter: Prompter, q: NewPinQuestion): Promise<NewPinAnswer> {
  const pin = await prompter.secret(q.first);
  if (!q.pattern.test(pin)) return { ok: false, message: q.invalid };
  const again = await prompter.secret(q.again);
  if (again !== pin) {
    return { ok: false, message: 'The two PINs are different. Run the command again.' };
  }
  return { ok: true, pin };
}
