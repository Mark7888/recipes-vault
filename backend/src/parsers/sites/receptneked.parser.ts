import * as cheerio from 'cheerio';
import type { Parser } from '../types.js';
import type { ParsedRecipe } from '../../types/index.js';
import {
  findJsonLdRecipe,
  jsonLdImages,
  jsonLdInstructions,
  jsonLdTags,
  parseDuration,
  parseServings,
  splitIngredient,
} from '../helpers.js';

/**
 * Receptneked publishes the whole recipe as JSON-LD, steps grouped into
 * sections included. What the generic extractor cannot do is split its
 * Hungarian ingredient lines ("20 dkg kókuszreszelék") into amount, unit and
 * name, and its categories make better tags than the long keyword list.
 */
const parser: Parser = {
  domain: 'receptneked.hu',
  async parse(html: string, url: string): Promise<ParsedRecipe> {
    const $ = cheerio.load(html);
    const jsonLd = findJsonLdRecipe($) ?? {};

    const title =
      (typeof jsonLd.name === 'string' ? jsonLd.name.trim() : '') ||
      $('h1').first().text().trim() ||
      'Untitled Recipe';

    const rawIngredients = Array.isArray(jsonLd.recipeIngredient) ? jsonLd.recipeIngredient : [];
    const ingredients = rawIngredients
      .filter((line): line is string => typeof line === 'string' && line.trim() !== '')
      .map(splitIngredient);

    const description = typeof jsonLd.description === 'string' ? jsonLd.description.trim() : '';

    return {
      title,
      sourceUrl: url,
      ingredients,
      instructions: jsonLdInstructions(jsonLd.recipeInstructions),
      prepTime: parseDuration(jsonLd.prepTime),
      cookTime: parseDuration(jsonLd.cookTime),
      servings: parseServings(jsonLd.recipeYield),
      notes: description || undefined,
      imageUrls: jsonLdImages(jsonLd.image),
      tags: jsonLdTags(jsonLd.recipeCategory),
      isFallback: false,
    };
  },
};

export default parser;
