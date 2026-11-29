import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addAmounts, formatAmount, formatScale, scaleAmount } from './amounts';

// The same cases the backend's merge math is tested against, so the two
// copies cannot drift apart.
const { cases } = JSON.parse(
  fs.readFileSync(new URL('../../../backend/src/services/__fixtures__/amount-sums.json', import.meta.url), 'utf8'),
) as { cases: [string, string, string][] };

describe('addAmounts', () => {
  it.each(cases)('adds %j and %j as %j, like the backend', (a, b, sum) => {
    expect(addAmounts(a, b)).toBe(sum);
  });
});

describe('formatAmount', () => {
  it.each([
    [2, '2'],
    [1.5, '1.5'],
    [2 / 3, '0.67'],
    [0.125, '0.13'],
    [1.999, '2'],
    [0, '0'],
  ])('writes %f as %j', (value, text) => {
    expect(formatAmount(value)).toBe(text);
  });

  it('formats a scale factor the same way', () => {
    expect(formatScale(0.5)).toBe('0.5');
    expect(formatScale(2)).toBe('2');
  });
});

describe('scaleAmount', () => {
  it.each([
    ['2', 2, '4'],
    ['1,5', 2, '3'],
    ['1.5', 3, '4.5'],
    ['1/2', 3, '1.5'],
    ['1 1/2', 2, '3'],
    ['3', 0.5, '1.5'],
    ['1', 1 / 3, '0.33'],
    ['½', 2, '1'],
    ['1½', 2, '3'],
    ['fél', 2, '1'],
    ['másfél', 2, '3'],
  ])('scales %j by %f to %j', (raw, factor, scaled) => {
    expect(scaleAmount(raw, factor)).toBe(scaled);
  });

  it.each([
    ['2-3', 2, '4-6'],
    ['2–3', 0.5, '1–1.5'],
    ['1/2 - 1', 2, '1-2'],
  ])('scales the range %j by %f to %j, keeping its dash', (raw, factor, scaled) => {
    expect(scaleAmount(raw, factor)).toBe(scaled);
  });

  it.each(['a pinch', 'to taste', '2 large', '1/0', '2-x'])('leaves %j, which is not a number, as it is', (raw) => {
    expect(scaleAmount(raw, 2)).toBe(raw);
  });

  it('hands back the trimmed text at 1x or for an empty amount', () => {
    expect(scaleAmount(' 2 ', 1)).toBe('2');
    expect(scaleAmount('  ', 3)).toBe('');
  });
});
