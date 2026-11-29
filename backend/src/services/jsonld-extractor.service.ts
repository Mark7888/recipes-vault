import * as cheerio from 'cheerio';
import {
  findJsonLdRecipe,
  jsonLdImages,
  jsonLdInstructions,
  parseDuration,
  parseServings,
} from '../parsers/helpers.js';
import type { ParsedRecipe, Ingredient } from '../types/index.js';

/**
 * Reads the schema.org Recipe most recipe sites embed for search engines.
 * Ingredients stay whole lines: without knowing the site's language, splitting
 * "1 (400 g) can tomatoes" into amount and unit does more harm than good.
 */
export function extractRecipeFromJsonLd(html: string, url: string): ParsedRecipe | null {
  const recipe = findJsonLdRecipe(cheerio.load(html));
  if (!recipe) return null;

  const rawIngredients = Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient : [];
  const ingredients: Ingredient[] = rawIngredients
    .filter((line): line is string => typeof line === 'string' && line.trim() !== '')
    .map((line) => ({ amount: '', unit: '', name: line.replace(/\s+/g, ' ').trim() }));

  const name = typeof recipe.name === 'string' ? recipe.name.trim() : '';
  const description = typeof recipe.description === 'string' ? recipe.description.trim() : '';

  return {
    title: name || 'Untitled Recipe',
    sourceUrl: url,
    ingredients,
    instructions: jsonLdInstructions(recipe.recipeInstructions),
    prepTime: parseDuration(recipe.prepTime),
    cookTime: parseDuration(recipe.cookTime),
    servings: parseServings(recipe.recipeYield),
    notes: description || undefined,
    imageUrls: jsonLdImages(recipe.image),
    isFallback: false,
  };
}
