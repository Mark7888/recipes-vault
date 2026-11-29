import type * as cheerio from 'cheerio';
import type { Ingredient, InstructionEntry } from '../types/index.js';

/**
 * Pieces every parser needs: reading schema.org Recipe data out of a page and
 * splitting free-text ingredient lines. The generic JSON-LD extractor and the
 * site parsers share them, so a fix to one shape of structured data reaches
 * every site that uses it.
 */

type JsonObject = Record<string, unknown>;

function isRecipeNode(value: unknown): value is JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const type = (value as JsonObject)['@type'];
  return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
}

function findRecipeIn(data: unknown): JsonObject | null {
  if (!data || typeof data !== 'object') return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findRecipeIn(item);
      if (found) return found;
    }
    return null;
  }
  if (isRecipeNode(data)) return data;
  const graph = (data as JsonObject)['@graph'];
  return graph ? findRecipeIn(graph) : null;
}

/**
 * The first schema.org Recipe on the page: a script of its own, an entry of a
 * top-level array, or a node of an `@graph`. Scripts that are not valid JSON
 * are skipped rather than ending the search.
 */
export function findJsonLdRecipe($: cheerio.CheerioAPI): JsonObject | null {
  const scripts = $('script[type="application/ld+json"]').toArray();
  for (const script of scripts) {
    try {
      const found = findRecipeIn(JSON.parse($(script).html() ?? ''));
      if (found) return found;
    } catch {
      // A broken block elsewhere on the page says nothing about this one.
    }
  }
  return null;
}

/** ISO 8601 durations as minutes: "PT1H30M" → 90, "P1DT2H" → 1560. */
export function parseDuration(iso: unknown): number | undefined {
  if (typeof iso !== 'string') return undefined;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i.exec(iso.trim());
  if (!match) return undefined;
  const [, days, hours, minutes] = match;
  const total = Number(days ?? 0) * 1440 + Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  return total > 0 ? total : undefined;
}

/**
 * How many a recipe serves. Sites write `recipeYield` as a number, as text
 * ("4", "4 adag", "4 személyre", "Serves 4") or as a list of both forms.
 */
export function parseServings(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
  if (typeof value === 'string') {
    const match = /\d+/.exec(value);
    const n = match ? Number.parseInt(match[0], 10) : NaN;
    return n > 0 ? n : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const n = parseServings(item);
      if (n) return n;
    }
  }
  return undefined;
}

/** Image URLs from `image`, which may be a URL, an ImageObject or a list of either. */
export function jsonLdImages(image: unknown): string[] {
  const one = (value: unknown): string | null => {
    if (typeof value === 'string') return value.trim() || null;
    if (value && typeof value === 'object') {
      const obj = value as JsonObject;
      const url = obj.url ?? obj.contentUrl;
      return typeof url === 'string' && url.trim() ? url.trim() : null;
    }
    return null;
  };
  const list = Array.isArray(image) ? image : [image];
  return [...new Set(list.map(one).filter((url): url is string => url !== null))];
}

function stepText(item: unknown): string {
  if (typeof item === 'string') return item.trim();
  if (item && typeof item === 'object') {
    const obj = item as JsonObject;
    const text = typeof obj.text === 'string' ? obj.text : typeof obj.name === 'string' ? obj.name : '';
    return text.trim();
  }
  return '';
}

/**
 * Steps from `recipeInstructions`: a block of text, a list of strings or
 * HowToSteps, or HowToSections that group steps under a heading. A section
 * becomes a heading entry followed by its steps, and the numbering runs on
 * across sections.
 */
export function jsonLdInstructions(raw: unknown): InstructionEntry[] {
  const entries: InstructionEntry[] = [];
  let step = 0;
  const addStep = (text: string) => {
    if (text) entries.push({ step: ++step, text });
  };

  if (typeof raw === 'string') {
    raw.split('\n').forEach((line) => addStep(line.trim()));
    return entries;
  }
  if (!Array.isArray(raw)) return entries;

  for (const item of raw) {
    const obj = item && typeof item === 'object' ? (item as JsonObject) : null;
    if (obj?.['@type'] === 'HowToSection' || Array.isArray(obj?.itemListElement)) {
      const steps = Array.isArray(obj?.itemListElement) ? obj.itemListElement : [];
      const title = typeof obj?.name === 'string' ? obj.name.trim() : '';
      // A heading with nothing under it would show up as a stray title.
      if (title && steps.some((s) => stepText(s))) entries.push({ type: 'section', title });
      steps.forEach((s) => addStep(stepText(s)));
    } else {
      addStep(stepText(item));
    }
  }
  return entries;
}

/** `keywords` or `recipeCategory` as lowercase, de-duplicated tags. */
export function jsonLdTags(value: unknown): string[] {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const tags: string[] = [];
  for (const part of parts) {
    const tag = typeof part === 'string' ? part.trim().toLowerCase() : '';
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/**
 * A number, fraction, range ("2-3") or vulgar fraction at the start of a
 * token, and what follows it ("80g" → "80" and "g").
 */
const NUMERIC_PREFIX = /^(\d+(?:[.,]\d+)?(?:\/\d+)?(?:[-–]\d+(?:[.,]\d+)?)?|[¼½¾⅓⅔⅛⅜⅝⅞])(.*)$/;

/** Hungarian amounts written as words, which scale like the numbers they stand for. */
const WORD_AMOUNTS = new Set(['fél', 'negyed', 'háromnegyed', 'másfél']);

/**
 * Splits a free-text ingredient line ("80g liszt", "2 db alma", "1 teáskanál
 * fahéj", "fél citrom leve") into amount, unit and name. A line that does not
 * start with an amount ("só", "kevés olaj") is all name.
 */
export function splitIngredient(line: string): Ingredient {
  const text = line.replace(/\s+/g, ' ').trim();
  const tokens = text.split(' ');
  const first = tokens[0] ?? '';

  let amount = '';
  let fusedUnit = '';
  const numeric = NUMERIC_PREFIX.exec(first);
  if (numeric) {
    amount = numeric[1];
    fusedUnit = numeric[2];
  } else if (WORD_AMOUNTS.has(first.toLowerCase())) {
    amount = first;
  }
  if (!amount) return { amount: '', unit: '', name: text };

  const rest = tokens.slice(1);
  if (fusedUnit) return { amount, unit: fusedUnit, name: rest.join(' ') };
  if (rest.length >= 2) return { amount, unit: rest[0], name: rest.slice(1).join(' ') };
  return { amount, unit: '', name: rest[0] ?? '' };
}
