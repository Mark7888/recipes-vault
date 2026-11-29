import * as cheerio from 'cheerio';
import type { Parser } from '../types.js';
import type { ParsedRecipe, IngredientEntry, InstructionEntry } from '../../types/index.js';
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

    // A recipe in parts has one list per part, each after a "Fehér piskóta:"
    // sub-title, which becomes a section.
    const ingredients: IngredientEntry[] = [];
    $('.recipe-container').find('p.sub-title, .ingredient-row .ingredient-data').each((_, el) => {
      const $el = $(el);
      if ($el.is('p.sub-title')) {
        const title = $el.text().replace(/\s+/g, ' ').trim().replace(/:$/, '').trim();
        if (title) ingredients.push({ type: 'section', title });
        return;
      }
      const name = ($el.attr('data-raw-name') ?? $el.find('.display-name').text()).trim();
      if (!name) return;
      const amount = ($el.attr('data-raw-qty') ?? $el.find('.display-qty').text()).trim();
      const unit = ($el.attr('data-raw-unit') ?? $el.find('.display-unit').text()).trim();
      ingredients.push({ amount, unit, name });
    });

    // One step per paragraph. A paragraph that is nothing but bold text
    // ("Fehér piskóta:") heads the steps after it; bold words inside a
    // sentence are just emphasis.
    const instructions: InstructionEntry[] = [];
    let step = 0;
    $('.recipe-preparation p').each((_, p) => {
      const $p = $(p);
      const text = $p.text().replace(/\s+/g, ' ').trim();
      // The block opens with an "Elkészítés:" label that is not a step.
      if (!text || /^Elkészítés(e)?:?$/i.test(text)) return;
      const bold = $p.children('b, strong');
      const allBold = bold.length > 0 && bold.text().replace(/\s+/g, ' ').trim() === text;
      if (allBold) instructions.push({ type: 'section', title: text.replace(/:$/, '').trim() });
      else instructions.push({ step: ++step, text });
    });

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
