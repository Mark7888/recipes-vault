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
    expect(recipe.ingredients.filter((e) => !('type' in e))).toHaveLength(16);
    expect(recipe.ingredients.slice(0, 2)).toEqual([
      { amount: '2', unit: 'ek', name: 'sertészsír' },
      { amount: '150', unit: 'g', name: 'füstölt szalonna' },
    ]);
    expect(recipe.ingredients).toContainEqual({ amount: '0.5', unit: 'csokor', name: 'petrezselyem' });
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'só' });
  });

  it('keeps the heading of a group of ingredients as a section', () => {
    // Regression: the <h5> group headings were dropped, so "A tálaláshoz"
    // (for serving) ran into the stew's own ingredients.
    expect(recipe.ingredients.slice(-4)).toEqual([
      { type: 'section', title: 'A tálaláshoz' },
      { amount: '200', unit: 'g', name: 'tejföl' },
      { amount: '0.5', unit: 'csokor', name: 'petrezselyem' },
      { amount: '', unit: '', name: 'friss kenyér' },
    ]);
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

describe('streetkitchen parser: a recipe in parts', async () => {
  const recipe = await parser.parse(fixture('streetkitchen-grouped'), 'https://streetkitchen.hu/receptek/fahejas-tekercs-keksz');

  it('puts every group of ingredients under its heading', () => {
    expect(recipe.ingredients.filter((e) => 'type' in e)).toEqual([
      { type: 'section', title: 'A tésztához' },
      { type: 'section', title: 'A fahéjas töltelékhez' },
      { type: 'section', title: 'A tetejére' },
      { type: 'section', title: 'A mascarponés krémhez' },
    ]);
    expect(recipe.ingredients[0]).toEqual({ type: 'section', title: 'A tésztához' });
    expect(recipe.ingredients.filter((e) => !('type' in e))).toHaveLength(14);
  });

  it('reads a range as one amount', () => {
    // Regression: "2 - 3 ek" came out as amount "2", unit "- 3 ek".
    expect(recipe.ingredients).toContainEqual({ amount: '2-3', unit: 'ek', name: 'juharszirupp' });
  });

  it('numbers the steps', () => {
    expect(recipe.instructions).toHaveLength(8);
    expect(recipe.instructions[7]).toMatchObject({ step: 8 });
  });
});

describe('streetkitchen parser: an older recipe without a step list', async () => {
  // Regression: these pages keep the method as text in the article body, and
  // came through with no steps at all.
  const recipe = await parser.parse(fixture('streetkitchen-textsteps'), 'https://streetkitchen.hu/receptek/citromos-csirkecomb');

  it('takes the method from the article text', () => {
    expect(recipe.instructions).toHaveLength(1);
    expect(recipe.instructions[0]).toMatchObject({ step: 1, text: expect.stringMatching(/^A csirkecombokat kettévágjuk/) });
    expect(recipe.instructions[0]).toMatchObject({ text: expect.stringMatching(/rizzsel tálaljuk/) });
  });

  it('still reads the ingredients', () => {
    expect(recipe.ingredients).toHaveLength(8);
    expect(recipe.ingredients[0]).toEqual({ amount: '2', unit: 'egész', name: 'csirkecomb' });
  });
});
