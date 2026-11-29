import { describe, expect, it } from 'vitest';
import parser from './streetkitchen.parser.js';
import { fixture } from './__fixtures__/load.js';

const URL = 'https://streetkitchen.hu/receptek/husos-kaposzta';

describe('streetkitchen parser', async () => {
  const recipe = await parser.parse(fixture('streetkitchen'), URL);

  it('reads the title, times, servings and description', () => {
    expect(recipe).toMatchObject({ title: 'Húsos káposzta', cookTime: 175, servings: 4, isFallback: false });
    // totalTime equals cookTime on this page, so there is no separate prep time.
    expect(recipe.prepTime).toBeUndefined();
    expect(recipe.notes).toMatch(/^Az egyik legegyszerűbb káposztás étel/);
  });

  it('reads each ingredient once, although the page renders the list twice', () => {
    expect(recipe.ingredients).toHaveLength(16);
    expect(recipe.ingredients.slice(0, 2)).toEqual([
      { amount: '2', unit: 'ek', name: 'sertészsír' },
      { amount: '150', unit: 'g', name: 'füstölt szalonna' },
    ]);
    expect(recipe.ingredients).toContainEqual({ amount: '0.5', unit: 'csokor', name: 'petrezselyem' });
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'só' });
  });

  it('numbers the steps', () => {
    expect(recipe.instructions).toHaveLength(8);
    expect(recipe.instructions[0]).toMatchObject({ step: 1, text: expect.stringMatching(/^A sertéslapockát/) });
  });

  it('takes the cover and the article photos, not teasers for other recipes', () => {
    expect(recipe.imageUrls).toEqual([
      'https://production.streetkitchen-cdn.com/husos-kaposzta-3-Fim_C-.webp',
      'https://production.streetkitchen-cdn.com/husos-kaposzta-2-3Ww7el.webp',
    ]);
  });

  it('collects tags from the tag links and the JSON-LD category, once each', () => {
    expect(recipe.tags).toEqual([
      'káposzta', 'húsos recept', 'káposztás recept', 'receptek', 'húsos kaják', 'káposztás receptek', 'friss', 'brutális kaják',
    ]);
  });
});
