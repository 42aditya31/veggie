import pg from 'pg';
import { describe, expect, it } from 'vitest';

// Importing the client registers the pg type parsers (side effect of the module).
import '../src/client';

type TypeId = (typeof pg.types.builtins)[keyof typeof pg.types.builtins];
const { INT8, DATE } = pg.types.builtins;

// pg-types declares getTypeParser as returning `any`; this alias states what a text parser is.
const getTypeParser: (oid: TypeId) => (value: string) => unknown = pg.types.getTypeParser;

describe('pg type parsers (02 §9 F1, 13 §3)', () => {
  it('reads int8 (paise, milli-units) as a number', () => {
    expect(getTypeParser(INT8)('1234500')).toBe(1_234_500);
  });

  it('refuses int8 values beyond Number.MAX_SAFE_INTEGER', () => {
    expect(() => getTypeParser(INT8)('9007199254740993')).toThrow(RangeError);
  });

  it('keeps a date (business date) as its YYYY-MM-DD text, independent of the server timezone', () => {
    expect(getTypeParser(DATE)('2026-11-30')).toBe('2026-11-30');
  });
});
