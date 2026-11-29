import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => ({ prisma: {} }));

const { addAmounts } = await import('./shopping-list.service.js');

const { cases } = JSON.parse(
  fs.readFileSync(new URL('./__fixtures__/amount-sums.json', import.meta.url), 'utf8'),
) as { cases: [string, string, string][] };

describe('addAmounts', () => {
  it.each(cases)('adds %j and %j as %j', (a, b, sum) => {
    expect(addAmounts(a, b)).toBe(sum);
  });
});
