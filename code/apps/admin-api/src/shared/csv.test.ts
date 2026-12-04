import { describe, expect, it } from 'vitest';

import { CSV_BOM, csvCell, csvLine } from './csv';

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

describe('csvLine', () => {
  it('joins the cells with commas and ends with CRLF', () => {
    expect(csvLine(['22-11-2026', 'Rent, Nov', '9800'])).toBe('22-11-2026,"Rent, Nov",9800\r\n');
  });

  it('a file starts with the byte-order mark spreadsheets look for', () => {
    expect(CSV_BOM).toBe('\ufeff');
  });
});
