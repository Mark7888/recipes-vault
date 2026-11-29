import * as cheerio from 'cheerio';
import type { Parser } from '../types.js';
import type { ParsedRecipe, Ingredient, IngredientEntry } from '../../types/index.js';
import { jsonLdInstructions } from '../helpers.js';

function parseDuration(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return undefined;
  const total = parseInt(match[1] || '0', 10) * 60 + parseInt(match[2] || '0', 10);
  return total > 0 ? total : undefined;
}

const NUMERIC_PREFIX = /^([\d.,/¼½¾⅓⅔⅛⅜⅝⅞]+)(.*)/;
function splitAmountUnit(token: string): [string, string] {
  const m = NUMERIC_PREFIX.exec(token);
  return m ? [m[1], m[2]] : ['', ''];
}

function parseIngredientString(str: string): Ingredient {
  const tokens = str.trim().split(/\s+/);
  const [amount, fusedUnit] = splitAmountUnit(tokens[0] ?? '');
  if (!amount) return { amount: '', unit: '', name: str.trim() };
  const rest = tokens.slice(1);
  if (fusedUnit) return { amount, unit: fusedUnit, name: rest.join(' ') };
  if (rest.length >= 2) return { amount, unit: rest[0], name: rest.slice(1).join(' ') };
  return { amount, unit: '', name: rest[0] ?? '' };
}

// Mindmegette embeds JSON-LD inside a @graph array, so we need to find the Recipe node within it.
function extractRecipeFromJsonLd($: cheerio.CheerioAPI): Record<string, unknown> {
  let recipe: Record<string, unknown> = {};
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).html() ?? '') as Record<string, unknown>;
      if (data['@type'] === 'Recipe') {
        recipe = data;
        return false;
      }
      const graph = data['@graph'];
      if (Array.isArray(graph)) {
        const node = graph.find((item) => (item as Record<string, unknown>)['@type'] === 'Recipe');
        if (node) {
          recipe = node as Record<string, unknown>;
          return false;
        }
      }
    } catch { /* skip */ }
  });
  return recipe;
}

const parser: Parser = {
  domain: 'mindmegette.hu',
  async parse(html: string, url: string): Promise<ParsedRecipe> {
    const $ = cheerio.load(html);
    const jsonLd = extractRecipeFromJsonLd($);

    const title =
      // The JSON-LD name carries the site's own suffix ("… | Mindmegette.hu").
      (jsonLd['name'] as string | undefined)?.replace(/\s*\|\s*Mindmegette(\.hu)?\s*$/i, '').trim() ||
      $('h1').first().text().trim() ||
      'Untitled Recipe';

    const prepTime = parseDuration(jsonLd['prepTime'] as string | undefined);
    const cookTime = parseDuration(jsonLd['cookTime'] as string | undefined);
    const notes = (jsonLd['description'] as string | undefined)?.trim() || undefined;

    const recipeYield = jsonLd['recipeYield'];
    const servings =
      typeof recipeYield === 'number'
        ? recipeYield
        : typeof recipeYield === 'string'
          ? parseInt(recipeYield, 10) || undefined
          : undefined;

    const rawImage = jsonLd['image'];
    const imageUrls: string[] = Array.isArray(rawImage)
      ? (rawImage as Array<string | { url: string }>).map((img) =>
          typeof img === 'string' ? img : img.url,
        ).filter(Boolean)
      : typeof rawImage === 'string'
        ? [rawImage]
        : [];

    // Ingredients from the rendered list, which groups them ("A tésztához:",
    // "A töltelékhez:") where the JSON-LD has one flat list. A row is the
    // amount (<strong>), the unit (<span>), the ingredient (a link) and a note
    // (<small>); a row without an amount has a qualifier ("kevés") in the span.
    const ingredients: IngredientEntry[] = [];
    $('.ingredients-wrapper').first().find('.ingredients-group, .ingredients-meta').each((_, el) => {
      const $el = $(el);
      const text = (sel: string) => $el.children(sel).first().text().replace(/\s+/g, ' ').trim();
      if ($el.hasClass('ingredients-group')) {
        const title = $el.text().replace(/\s+/g, ' ').trim().replace(/:$/, '').trim();
        if (title) ingredients.push({ type: 'section', title });
        return;
      }
      const baseName = text('a') || text('.ingredients-name');
      if (!baseName) return;
      const amount = text('strong');
      const span = text('span');
      const note = text('small').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
      const name = [amount ? '' : span, baseName, note].filter(Boolean).join(' ');
      ingredients.push({ amount, unit: amount ? span : '', name });
    });
    if (!ingredients.some((e) => !('type' in e))) {
      const raw = jsonLd['recipeIngredient'] as string[] | undefined;
      ingredients.splice(0, ingredients.length, ...(raw ?? []).map(parseIngredientString));
    }

    // Steps come as HowToSteps or, on older recipes, as one block of text that
    // opens with an "Elkészítés:" label.
    const instructions = jsonLdInstructions(jsonLd['recipeInstructions']).map((entry) =>
      'text' in entry ? { ...entry, text: entry.text.replace(/^Elkészítése?:\s*/i, '') } : entry,
    );

    // Tags appear twice (mobile + desktop widget), so dedupe by name. Top-level
    // /receptkategoria/<category> links are generic section names ("alkalom",
    // "allergének", …) — only /cimke/… tags and category leaves are real tags.
    const tags: string[] = [];
    $('a.tag').each((_, a) => {
      const href = $(a).attr('href') ?? '';
      const name = $(a).text().trim().toLowerCase();
      if (!name) return;
      const segments = href.split('/').filter(Boolean);
      if (segments[0] === 'receptkategoria' && segments.length < 3) return;
      if (!tags.includes(name)) tags.push(name);
    });

    return {
      title,
      sourceUrl: url,
      ingredients,
      instructions,
      prepTime,
      cookTime,
      servings,
      notes,
      imageUrls,
      tags,
      isFallback: false,
    };
  },
};

export default parser;
