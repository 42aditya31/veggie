import { PassThrough, Readable, Writable } from 'node:stream';

import { describe, expect, it, vi } from 'vitest';

import { type CliIo, createPrompter } from './prompt';

function capture() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  return { stream, text: () => chunks.join('') };
}

/** A stand-in terminal: keystrokes are pushed as data, raw mode is recorded. */
function fakeTerminal() {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode: vi.fn<(mode: boolean) => void>(),
  });
  return input;
}

describe('createPrompter, piped input', () => {
  it('takes one line per question and stops when the input ends', async () => {
    const out = capture();
    const io: CliIo = {
      input: Readable.from(['482913\r\n5678\n']),
      output: out.stream,
      error: out.stream,
    };
    const prompter = createPrompter(io);

    expect(await prompter.secret('PIN: ')).toBe('482913');
    expect(await prompter.secret('Approval PIN: ')).toBe('5678');
    await expect(prompter.secret('More: ')).rejects.toThrow(
      'The input ended before every PIN was given (one per line).',
    );
    prompter.close();
    expect(out.text()).toContain('PIN: ');
  });
});

describe('createPrompter, terminal', () => {
  it('reads keystrokes without echoing them, with backspace', async () => {
    const input = fakeTerminal();
    const out = capture();
    const prompter = createPrompter({ input, output: out.stream, error: out.stream });

    const answer = prompter.secret('Owner PIN (6 digits): ');
    input.write('4829\u007f');
    input.write('913\r');

    expect(await answer).toBe('482913');
    expect(out.text()).toBe('Owner PIN (6 digits): \n');
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
    prompter.close();
  });

  it('stops on Ctrl+C', async () => {
    const input = fakeTerminal();
    const out = capture();
    const prompter = createPrompter({ input, output: out.stream, error: out.stream });

    const answer = prompter.secret('Owner PIN (6 digits): ');
    input.write('12\u0003');

    await expect(answer).rejects.toThrow('Cancelled.');
    expect(input.setRawMode).toHaveBeenLastCalledWith(false);
    prompter.close();
  });
});
