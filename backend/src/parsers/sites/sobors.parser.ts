import * as cheerio from 'cheerio';
import type { Parser } from '../types.js';
import type { ParsedRecipe, Ingredient, Instruction } from '../../types/index.js';
import { findJsonLdRecipe, jsonLdImages, jsonLdTags, parseDuration, parseServings } from '../helpers.js';

/**
 * Sóbors renders the recipe card in HTML with amount, unit and name already in
 * separate spans, and its JSON-LD crams every step into one HowToStep — so the
 * ingredients and steps come from the page, and the rest from the JSON-LD.
 */
const parser: Parser = {
  domain: 'sobors.hu',
  async parse(html: string, url: string): Promise<ParsedRecipe> {
    const $ = cheerio.load(html);
    const jsonLd = findJsonLdRecipe($) ?? {};

    const title =
      $('.recipe-title').first().text().trim() ||
      (typeof jsonLd.name === 'string' ? jsonLd.name.trim() : '') ||
      $('h1').first().text().trim() ||
      'Untitled Recipe';

    const ingredients: Ingredient[] = [];
    $('.ingredient-row .ingredient-data').each((_, el) => {
      const $el = $(el);
      const name = ($el.attr('data-raw-name') ?? $el.find('.display-name').text()).trim();
      if (!name) return;
      const amount = ($el.attr('data-raw-qty') ?? $el.find('.display-qty').text()).trim();
      const unit = ($el.attr('data-raw-unit') ?? $el.find('.display-unit').text()).trim();
      ingredients.push({ amount, unit, name });
    });

    const instructions: Instruction[] = $('.recipe-preparation p')
      .map((_, p) => $(p).text().replace(/\s+/g, ' ').trim())
      .get()
      // The block opens with an "Elkészítés:" label that is not a step.
      .filter((text) => text && !/^Elkészítés(e)?:?$/i.test(text))
      .map((text, i) => ({ step: i + 1, text }));

    const description = typeof jsonLd.description === 'string' ? jsonLd.description.trim() : '';

    // The JSON-LD lists the same photo in several crops; one copy is enough.
    const imageUrls = jsonLdImages(jsonLd.image).slice(0, 1);
    if (imageUrls.length === 0) {
      const src = $('.recipe-header img').first().attr('src');
      if (src) imageUrls.push(new URL(src, url).toString());
    }

    return {
      title,
      sourceUrl: url,
      ingredients,
      instructions,
      prepTime: parseDuration(jsonLd.prepTime),
      cookTime: parseDuration(jsonLd.cookTime),
      servings: parseServings(jsonLd.recipeYield),
      notes: description || undefined,
      imageUrls,
      // The page's tag links include site-wide ones; the keywords are the recipe's own.
      tags: jsonLdTags(jsonLd.keywords),
      isFallback: false,
    };
  },
};

export default parser;
