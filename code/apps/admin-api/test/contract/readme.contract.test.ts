// README.md tells the Admin Frontend (and its Claude) which endpoints exist. It must name each one.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ENDPOINT_NAMES } from '../helpers/endpoints';

const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');

describe('README.md', () => {
  it('names every endpoint of the contract', () => {
    expect(ENDPOINT_NAMES.filter((name) => !readme.includes(`\`${name}\``))).toEqual([]);
  });

  it('says how many there are', () => {
    expect(readme).toContain(`**${String(ENDPOINT_NAMES.length)} of 91 endpoints**`);
  });
});
