import { describe, expect, it } from 'vitest';

import { csvCell, csvFile } from './csv';

describe('csvCell (RFC 4180, 04 #57)', () => {
  it('leaves plain text alone', () => {
    expect(csvCell('Vashi APMC · vegetables')).toBe('Vashi APMC · vegetables');
    expect(csvCell('')).toBe('');
  });

  it('quotes commas, quotes and newlines, doubling the quotes', () => {
    expect(csvCell('Rent, Nov')).toBe('"Rent, Nov"');
    expect(csvCell('Said "paid"')).toBe('"Said ""paid"""');
    expect(csvCell('line 1\nline 2')).toBe('"line 1\nline 2"');
  });

  it('defuses anything a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91 98200')).toBe("'+91 98200");
    expect(csvCell('-60')).toBe("'-60");
    expect(csvCell('@sum')).toBe("'@sum");
    expect(csvCell('\tx')).toBe("'\tx");
  });
});

describe('csvFile', () => {
  it('starts with a byte-order mark and ends every line with CRLF', () => {
    expect(csvFile(['Date', 'Amount'], [['22-11-2026', '9800']])).toBe(
      '﻿Date,Amount\r\n22-11-2026,9800\r\n',
    );
  });

  it('is just the header without rows', () => {
    expect(csvFile(['Date'], [])).toBe('﻿Date\r\n');
  });
});
