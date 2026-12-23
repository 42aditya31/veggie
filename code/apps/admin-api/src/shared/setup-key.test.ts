import { describe, expect, it } from 'vitest';

import {
  generateSetupKey,
  hashSetupKey,
  SETUP_KEY_PREFIX,
  setupKeyId,
  setupKeyMatches,
} from './setup-key';

describe('owner setup key (spec 17 §2.2)', () => {
  it('is 32 random bytes after the prefix, different every time', () => {
    const a = generateSetupKey();
    const b = generateSetupKey();
    expect(a.key.startsWith(SETUP_KEY_PREFIX)).toBe(true);
    expect(Buffer.from(a.key.slice(SETUP_KEY_PREFIX.length), 'base64url')).toHaveLength(32);
    expect(a.key).not.toBe(b.key);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).toBe(hashSetupKey(a.key));
  });

  it('matches the key it was made from, with spaces around it too, and nothing else', () => {
    const { key, hash } = generateSetupKey();
    expect(setupKeyMatches(key, hash)).toBe(true);
    expect(setupKeyMatches(`  ${key}\n`, hash)).toBe(true);
    expect(setupKeyMatches(generateSetupKey().key, hash)).toBe(false);
    expect(setupKeyMatches('', hash)).toBe(false);
    expect(setupKeyMatches(key.toUpperCase(), hash)).toBe(false);
  });

  it('names a key by its hash without showing the hash', () => {
    const { hash } = generateSetupKey();
    const id = setupKeyId(hash);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    expect(id).toBe(setupKeyId(hash));
    expect(hash).not.toContain(id);
    expect(setupKeyId(generateSetupKey().hash)).not.toBe(id);
  });
});
