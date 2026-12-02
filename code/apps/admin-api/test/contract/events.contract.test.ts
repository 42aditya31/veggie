// 04 §C.16.3, §B.9: event payloads carry ids and change kinds only. Every stream receives every
// event whatever the role, so a payload must never hold a cost, margin, salary, PIN or pairing
// code. The outbox validates each payload against these schemas before it is stored (13 §11).
import { EVENT_PAYLOADS } from '@vp/api-core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/** Every field name a schema can carry, nested ones as `parent.child`. */
function fieldNames(schema: unknown, prefix = ''): string[] {
  if (schema instanceof z.ZodObject) {
    return Object.entries(schema.shape).flatMap(([key, inner]) => [
      `${prefix}${key}`,
      ...fieldNames(inner, `${prefix}${key}.`),
    ]);
  }
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return fieldNames(schema.unwrap(), prefix);
  }
  if (schema instanceof z.ZodArray) return fieldNames(schema.element, prefix);
  return [];
}

const SENSITIVE = /cost|margin|salary|pin|pairing/i;

describe('event payload schemas (04 §C.16.3)', () => {
  it('carry ids and change kinds only: no cost, margin, salary, PIN or pairing code', () => {
    for (const [type, schema] of Object.entries(EVENT_PAYLOADS)) {
      const sensitive = fieldNames(schema).filter((name) => SENSITIVE.test(name));
      expect(sensitive, type).toEqual([]);
    }
  });

  it('are read field by field (the check above is not empty)', () => {
    expect(fieldNames(EVENT_PAYLOADS['terminal.updated'])).toEqual([
      'terminalCode',
      'changes',
      'assignedCashierCode',
      'locked',
    ]);
    expect(fieldNames(EVENT_PAYLOADS['staff.changed'])).toEqual([
      'employeeCode',
      'change',
      'month',
    ]);
  });
});
