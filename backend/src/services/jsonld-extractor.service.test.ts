import { describe, expect, it } from 'vitest';
import { extractRecipeFromJsonLd } from './jsonld-extractor.service.js';

const URL = 'https://example.com/recipe';
const html = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

describe('extractRecipeFromJsonLd', () => {
  it('reads a complete recipe', () => {
    const recipe = extractRecipeFromJsonLd(
      html({
        '@context': 'https://schema.org',
        '@type': 'Recipe',
        name: ' Pancakes ',
        description: 'Fluffy.',
        recipeIngredient: ['2 cups  flour', ' 1 egg', ''],
        recipeInstructions: [{ '@type': 'HowToStep', text: 'Mix.' }, { '@type': 'HowToStep', text: 'Fry.' }],
        prepTime: 'PT10M',
        cookTime: 'PT1H5M',
        recipeYield: ['4', '4 servings'],
        image: [{ '@type': 'ImageObject', url: 'https://example.com/p.jpg' }],
      }),
      URL,
    );

    expect(recipe).toEqual({
      title: 'Pancakes',
      sourceUrl: URL,
      ingredients: [
        { amount: '', unit: '', name: '2 cups flour' },
        { amount: '', unit: '', name: '1 egg' },
      ],
      instructions: [
        { step: 1, text: 'Mix.' },
        { step: 2, text: 'Fry.' },
      ],
      prepTime: 10,
      cookTime: 65,
      servings: 4,
      notes: 'Fluffy.',
      imageUrls: ['https://example.com/p.jpg'],
      isFallback: false,
    });
  });

  it('reads servings written as text', () => {
    // Regression: only a numeric recipeYield was read, and most sites write text.
    expect(extractRecipeFromJsonLd(html({ '@type': 'Recipe', recipeYield: '6 adag' }), URL)?.servings).toBe(6);
  });

  it('keeps the steps grouped under HowToSection headings', () => {
    // Regression: steps inside a HowToSection were dropped altogether.
    const recipe = extractRecipeFromJsonLd(
      html({
        '@type': 'Recipe',
        name: 'Layered',
        recipeInstructions: [
          { '@type': 'HowToSection', name: 'Base', itemListElement: [{ '@type': 'HowToStep', text: 'Bake the base.' }] },
          { '@type': 'HowToSection', name: 'Cream', itemListElement: [{ '@type': 'HowToStep', text: 'Whip.' }] },
        ],
      }),
      URL,
    );
    expect(recipe?.instructions).toEqual([
      { type: 'section', title: 'Base' },
      { step: 1, text: 'Bake the base.' },
      { type: 'section', title: 'Cream' },
      { step: 2, text: 'Whip.' },
    ]);
  });

  it('finds the recipe in an @graph and names an untitled one', () => {
    const recipe = extractRecipeFromJsonLd(html({ '@graph': [{ '@type': 'WebSite' }, { '@type': 'Recipe' }] }), URL);
    expect(recipe).toMatchObject({ title: 'Untitled Recipe', ingredients: [], instructions: [], imageUrls: [] });
    expect(recipe?.notes).toBeUndefined();
  });

  it('answers null for a page without a recipe', () => {
    expect(extractRecipeFromJsonLd(html({ '@type': 'Article', name: 'News' }), URL)).toBeNull();
    expect(extractRecipeFromJsonLd('<html><body>Hello</body></html>', URL)).toBeNull();
  });
});
