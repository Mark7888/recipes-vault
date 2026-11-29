import { describe, expect, it } from 'vitest';
import parser from './mindmegette.parser.js';
import { fixture } from './__fixtures__/load.js';

const URL = 'https://www.mindmegette.hu/recept/a-legjobb-palacsintateszta';

describe('mindmegette parser', async () => {
  const recipe = await parser.parse(fixture('mindmegette'), URL);

  it('reads the title without the site name the JSON-LD appends to it', () => {
    // Regression: the title came out as "A legjobb palacsintatészta | Mindmegette.hu".
    expect(recipe.title).toBe('A legjobb palacsintatészta');
  });

  it('reads times, servings, description and the image from the JSON-LD @graph', () => {
    expect(recipe).toMatchObject({ prepTime: 5, cookTime: 30, servings: 4, isFallback: false });
    expect(recipe.notes).toMatch(/^A legjobb palacsintatészta recepttel/);
    expect(recipe.imageUrls).toHaveLength(1);
    expect(recipe.imageUrls[0]).toMatch(/^https:\/\/cdn\.mindmegette\.hu\//);
  });

  it('reads the ingredients from the page, with the group heading', () => {
    // The rendered list carries the "A sütéshez" (for frying) group the
    // JSON-LD's flat list leaves out.
    expect(recipe.ingredients).toEqual([
      { amount: '20', unit: 'dkg', name: 'liszt' },
      { amount: '2', unit: 'db', name: 'tojás' },
      { amount: '3', unit: 'dl', name: 'tej' },
      { amount: '2', unit: 'dl', name: 'szénsavas ásványvíz' },
      { amount: '1', unit: 'csipet', name: 'só' },
      { amount: '0.75', unit: 'dl', name: 'olaj' },
      { type: 'section', title: 'A sütéshez' },
      { amount: '', unit: '', name: 'kevés olaj' },
    ]);
  });

  it('numbers the steps', () => {
    expect(recipe.instructions.map((s) => ('step' in s ? s.step : null))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('de-duplicates tags and skips the generic top-level categories', () => {
    expect(recipe.tags).toContain('palacsinta');
    expect(recipe.tags).toContain('vegetáriánus');
    expect(new Set(recipe.tags).size).toBe(recipe.tags!.length);
    expect(recipe.tags).toHaveLength(20);
  });
});

describe('mindmegette parser: a recipe in parts', async () => {
  const recipe = await parser.parse(fixture('mindmegette-grouped'), 'https://www.mindmegette.hu/recept/bejgli-diosan-es-makosan');

  it('puts every group of ingredients under its heading, without the trailing colon', () => {
    // Regression: the walnut and the poppy-seed fillings ran together into
    // one list, the same ingredients listed twice.
    expect(recipe.ingredients.filter((e) => 'type' in e).map((e) => ('title' in e ? e.title : ''))).toEqual([
      'A tésztához',
      'A diós töltelékhez (1 db rúdhoz)',
      'A mákos töltelékhez (1 db rúdhoz)',
      'A kenéshez',
    ]);
    expect(recipe.ingredients.filter((e) => !('type' in e))).toHaveLength(24);
    expect(recipe.ingredients.at(-1)).toEqual({ amount: '1', unit: 'db', name: 'tojás' });
  });

  it('keeps an amount without a number with the name', () => {
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'csipet só' });
  });
});

describe('mindmegette parser: steps given as one block of text', async () => {
  // Regression: a recipe whose JSON-LD steps are a single string made the
  // parser throw, and the capture fell back to the generic extractor.
  const recipe = await parser.parse(fixture('mindmegette-textsteps'), 'https://www.mindmegette.hu/recept/ferdinand-csiga');

  it('reads the text as a step, without its "Elkészítés:" label', () => {
    expect(recipe.instructions).toHaveLength(1);
    expect(recipe.instructions[0]).toMatchObject({ step: 1, text: expect.stringMatching(/^A tészta hozzávalóit bedagasztjuk/) });
  });

  it('tidies a note on an ingredient', () => {
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'só (pici)' });
  });
});
