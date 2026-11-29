// Mirrors the backend merge math (shopping-list.service.ts) so the flat view
// can sum amounts of rows coming from different recipes for display, and
// scales those amounts when a recipe is cooked at a multiple of its own size.

const VULGAR_FRACTIONS: Record<string, number> = {
  '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
};

// Hungarian amounts written as words; the site parsers keep them as the amount.
const WORD_AMOUNTS: Record<string, number> = { 'negyed': 0.25, 'fél': 0.5, 'háromnegyed': 0.75, 'másfél': 1.5 };

// Parses "2", "1.5", "1,5", "1/2", "1 1/2", "½", "1½" and the Hungarian
// word amounts ("fél"); null for anything else (e.g. "a pinch"), which is
// kept as text.
function parseAmount(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!s) return null;
  const word = WORD_AMOUNTS[s.toLowerCase()];
  if (word !== undefined) return word;
  // A whole number with a vulgar fraction: "½", "1½", "1 ½".
  let m = /^(?:(\d+)\s*)?([¼½¾⅓⅔⅛⅜⅝⅞])$/.exec(s);
  if (m) return Number(m[1] ?? 0) + VULGAR_FRACTIONS[m[2]];
  // A zero denominator is a typo, not Infinity: kept as text, like "a pinch".
  m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (m) return Number(m[3]) === 0 ? null : Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\/(\d+)$/.exec(s);
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  return null;
}

/**
 * Renders a computed amount back into the plain text the list stores: at most
 * two decimals, trailing zeros dropped ("2", "1.5", "0.67"). Everything that
 * reads amounts again — the merge above, a later scaling — parses this back.
 */
export function formatAmount(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function addAmounts(a: string, b: string): string {
  const ta = a.trim();
  const tb = b.trim();
  if (!ta) return tb;
  if (!tb) return ta;
  const pa = parseAmount(ta);
  const pb = parseAmount(tb);
  if (pa !== null && pb !== null) {
    return formatAmount(pa + pb);
  }
  return `${ta} + ${tb}`;
}

/**
 * Multiplies an amount by a recipe scale. Anything readable as a number —
 * "2", "1,5", "1/2", "1 1/2", and ranges like "2-3" — comes back multiplied;
 * anything else ("a pinch", "to taste") is handed back untouched, because
 * there is no sensible way to double it.
 */
export function scaleAmount(raw: string, factor: number): string {
  const text = raw.trim();
  if (!text || factor === 1) return text;

  // A range keeps its dash: "2-3" at 2x is "4-6", not "10".
  const range = /^(.+?)\s*([-–—])\s*(.+)$/.exec(text);
  if (range) {
    const low = parseAmount(range[1]);
    const high = parseAmount(range[3]);
    if (low !== null && high !== null) {
      return `${formatAmount(low * factor)}${range[2]}${formatAmount(high * factor)}`;
    }
  }

  const value = parseAmount(text);
  return value === null ? text : formatAmount(value * factor);
}

/** "2", "1.5", "0.5" — how a scale factor reads in a button or a label. */
export function formatScale(factor: number): string {
  return formatAmount(factor);
}
