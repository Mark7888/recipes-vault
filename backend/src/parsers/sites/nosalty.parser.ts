import * as cheerio from 'cheerio';
import type { Parser } from '../types.js';
import type { ParsedRecipe, Ingredient, Instruction } from '../../types/index.js';

function parseDuration(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return undefined;
  const total = parseInt(match[1] || '0', 10) * 60 + parseInt(match[2] || '0', 10);
  return total > 0 ? total : undefined;
}

// Splits a token like "80g" into ["80", "g"] or "2" into ["2", ""].
// Returns ["", ""] if the token doesn't start with a digit or fraction.
const NUMERIC_PREFIX = /^([\d.,/¼½¾⅓⅔⅛⅜⅝⅞]+)(.*)/;
function splitAmountUnit(token: string): [string, string] {
  const m = NUMERIC_PREFIX.exec(token);
  return m ? [m[1], m[2]] : ['', ''];
}

// Parses "80g Liszt", "2 db Alma", "1 teáskanál Fahéj" → Ingredient
function parseIngredientString(str: string): Ingredient {
  const tokens = str.trim().split(/\s+/);
  const [amount, fusedUnit] = splitAmountUnit(tokens[0] ?? '');
  if (!amount) return { amount: '', unit: '', name: str.trim() };
  const rest = tokens.slice(1);
  if (fusedUnit) return { amount, unit: fusedUnit, name: rest.join(' ') };
  if (rest.length >= 2) return { amount, unit: rest[0], name: rest.slice(1).join(' ') };
  return { amount, unit: '', name: rest[0] ?? '' };
}

function parseIngredientsFromJsonLd(raw: string[]): Ingredient[] {
  return raw.map(parseIngredientString);
}

const parser: Parser = {
  domain: 'nosalty.hu',
  async parse(html: string, url: string): Promise<ParsedRecipe> {
    const $ = cheerio.load(html);

    let jsonLd: Record<string, unknown> = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const data = JSON.parse($(el).html() ?? '') as Record<string, unknown>;
        if (data['@type'] === 'Recipe') jsonLd = data;
      } catch { /* skip */ }
    });

    const title =
      (jsonLd['name'] as string | undefined)?.trim() ||
      $('h1').first().text().trim() ||
      'Untitled Recipe';

    const prepTime = parseDuration(jsonLd['prepTime'] as string | undefined);
    const cookTime = parseDuration(jsonLd['cookTime'] as string | undefined);
    const notes = (jsonLd['description'] as string | undefined)?.trim() || undefined;
    const servings =
      typeof jsonLd['recipeYield'] === 'number'
        ? (jsonLd['recipeYield'] as number)
        : undefined;

    const rawImages = jsonLd['image'] as Array<{ url: string } | string> | undefined;
    // The same photo comes in several crops that differ only in the query
    // string; downloading each would give the recipe three copies of it.
    const imageUrls: string[] = [];
    const seenImages = new Set<string>();
    for (const img of rawImages ?? []) {
      const src = typeof img === 'string' ? img : img?.url;
      if (!src) continue;
      const key = src.split('?')[0];
      if (seenImages.has(key)) continue;
      seenImages.add(key);
      imageUrls.push(src);
    }

    // Ingredients from the recipe's own list. The page reuses the same
    // "-nutrition" list markup for its per-portion and per-100 g nutrition
    // tables, so the list has to be the one inside the ingredients block.
    // In a row, the text before the ingredient link is its amount ("1 kg") and
    // the text after it a note ("ízlés szerint", "(vagy apróbb burgonya)").
    const ingredients: Ingredient[] = [];
    $('.p-recipe__ingredients ul[class~="-nutrition"]').first().find('li.m-list__item').each((_, li) => {
      const $li = $(li);
      const $link = $li.find('a').first();
      const baseName = $link.text().trim();
      if (!baseName) return;
      const before = $link.prevAll('span').toArray().reverse().map((el) => $(el).text().trim()).join(' ').trim();
      const after = $link.nextAll('span').toArray().map((el) => $(el).text().trim()).filter(Boolean).join(' ');
      const parts = before.split(/\s+/).filter(Boolean);
      const [amount, fusedUnit] = splitAmountUnit(parts[0] ?? '');
      const unit = amount ? fusedUnit || parts.slice(1).join(' ') : '';
      // Text before the link that is not an amount ("kevés") belongs to the name.
      const name = [amount ? '' : before, baseName, after].filter(Boolean).join(' ');
      ingredients.push({ amount, unit, name });
    });

    // Fall back to JSON-LD strings if HTML yielded nothing
    if (ingredients.length === 0) {
      const raw = jsonLd['recipeIngredient'] as string[] | undefined;
      ingredients.push(...parseIngredientsFromJsonLd(raw ?? []));
    }

    const rawInstructions = jsonLd['recipeInstructions'] as
      | Array<string | { text: string }>
      | undefined;
    const instructions: Instruction[] = (rawInstructions ?? [])
      .map((item) => (typeof item === 'string' ? item : item.text))
      .filter(Boolean)
      .map((text, i) => ({ step: i + 1, text: text.trim() }));

    // Tags: only the recipe's own attribute list — other m-tags lists on the
    // page (popular/site-wide tag clouds) are identical on every recipe page
    const tags: string[] = [];
    $('.p-recipe__attributeList ul.m-tags a.m-tags__tagItem').each((_, a) => {
      const name = $(a).text().trim().toLowerCase();
      if (name && !tags.includes(name)) tags.push(name);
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
