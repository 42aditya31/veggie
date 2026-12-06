import { describe, expect, it } from 'vitest';

import { parseScaleLine } from './scale-line-parser';

/** Real-world lines from common shop scales (05 §D.2): [line, grossMilli or null, ST token]. */
const CASES: [string, number | null, boolean][] = [
  ['ST,GS,+001.235kg', 1235, true],
  ['US,GS,  0.865 kg', 865, false],
  ['1235 g', 1235, false],
  ['  -0.004kg', -4, false],
  ['0.500', 500, false],
  ['OL', null, false],
  ['', null, false],
  ['ST,NT,+000.000kg', 0, true],
  ['ST,GS,+12.5kg', 12500, true],
  ['WT: 2.250 KG', 2250, false],
  ['  250G', 250, false],
  ['2.2505kg', 2251, false],
  ['2.2504 kg', 2250, false],
  ['ST 0.120', 120, true],
  ['STEADY 1.000kg', 1000, false],
  ['US,GS,-0.010kg', -10, false],
  ['+0001.000kg', 1000, false],
  ['N 1.5', 1500, false],
  ['G 999 g', 999, false],
  ['5kg', 5000, false],
  ['0', 0, false],
  ['ST,GS,+0.002kg', 2, true],
  ['ERR', null, false],
  ['----', null, false],
  ['ST,GS,   7.003 kg', 7003, true],
  ['US 3.333kg', 3333, false],
  ['ST,GS,+000.999kg', 999, true],
  ['W:+00.450kg ST', 450, true],
  ['ST,GS,+001.235kg\r', 1235, true],
  ['\tUS,GS,+0.735 kg', 735, false],
  ['ST,GS,+0010.5g', 11, true],
  ['ST,TR,+000.000kg', 0, true],
];

describe('scale line parser (05 §D.2)', () => {
  it.each(CASES)('%j → %s', (line, gross, st) => {
    const r = parseScaleLine(line);
    if (gross === null) expect(r).toBeNull();
    else expect(r).toEqual({ grossMilli: gross, hasStToken: st });
  });

  it('discards lines longer than 256 characters (garbage protection)', () => {
    expect(parseScaleLine(`1.000kg${' '.repeat(300)}`)).toBeNull();
  });
});
