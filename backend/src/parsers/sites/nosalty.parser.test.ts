import { describe, expect, it } from 'vitest';
import parser from './nosalty.parser.js';
import { fixture } from './__fixtures__/load.js';

const URL = 'https://www.nosalty.hu/recept/klasszikus-majonezes-krumplisalata';

describe('nosalty parser', async () => {
  const recipe = await parser.parse(fixture('nosalty'), URL);

  it('reads the title, times, servings and description', () => {
    expect(recipe).toMatchObject({
      title: 'Klasszikus majonézes krumplisaláta',
      sourceUrl: URL,
      prepTime: 40,
      cookTime: 20,
      servings: 8,
      isFallback: false,
    });
    expect(recipe.notes).toMatch(/^Ez a krumplisaláta hagyományosan/);
  });

  it('reads only the ingredient list, not the nutrition tables that share its markup', () => {
    // Regression: every per-portion and per-100 g nutrition row came through
    // as an ingredient too (56 rows for a 14-ingredient recipe).
    expect(recipe.ingredients).toHaveLength(14);
    expect(recipe.ingredients.slice(0, 3)).toEqual([
      { amount: '1', unit: 'kg', name: 'újkrumpli (vagy apróbb szemű piros burgonya)' },
      { amount: '2', unit: 'közepes fej', name: 'lilahagyma' },
      { amount: '1', unit: 'l', name: 'víz' },
    ]);
    expect(recipe.ingredients.at(-1)).toEqual({ amount: '2', unit: 'ek', name: 'cukor' });
  });

  it('keeps a note after the ingredient as part of its name, not as its unit', () => {
    // Regression: "só – ízlés szerint" came out as unit "szerint".
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'só ízlés szerint' });
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'bors ízlés szerint' });
  });

  it('numbers the steps', () => {
    expect(recipe.instructions).toHaveLength(7);
    expect(recipe.instructions[0]).toMatchObject({ step: 1, text: expect.stringMatching(/^A burgonyákat megpucoljuk/) });
    expect(recipe.instructions[6]).toMatchObject({ step: 7 });
  });

  it('takes one copy of a photo that the page lists in several crops', () => {
    expect(recipe.imageUrls).toEqual([
      expect.stringMatching(/^https:\/\/image-api\.nosalty\.hu\/.*klasszikus-majonezes-krumplisalata\.jpeg\?/),
    ]);
  });

  it("takes the recipe's own tags, not the site-wide tag cloud", () => {
    expect(recipe.tags).toContain('krumplisaláta');
    expect(recipe.tags).toContain('magyar');
    expect(recipe.tags).toHaveLength(17);
  });
});

describe('nosalty parser: a recipe in parts', async () => {
  const recipe = await parser.parse(
    fixture('nosalty-grouped'),
    'https://www.nosalty.hu/recept/bajai-halaszle-eredeti-recept-hazi-gyufateszta',
  );

  it('reads every group of ingredients, under its heading', () => {
    // Regression: only the first group was read, so the pasta for the fish
    // soup went missing.
    expect(recipe.ingredients[0]).toEqual({ type: 'section', title: 'A halászléhez' });
    expect(recipe.ingredients.slice(-4)).toEqual([
      { type: 'section', title: 'A házi gyufatésztához' },
      { amount: '200', unit: 'g', name: 'finomliszt' },
      { amount: '2', unit: 'db', name: 'tojás' },
      { amount: '2', unit: 'csepp', name: 'víz' },
    ]);
    expect(recipe.ingredients.filter((e) => !('type' in e))).toHaveLength(11);
  });

  it('groups the steps the same way, numbering them across the groups', () => {
    const outline = recipe.instructions.map((e) => ('type' in e ? `# ${e.title}` : e.step));
    expect(outline).toEqual(['# A halászléhez', 1, 2, 3, 4, 5, 6, '# A házi gyufatésztához', 7, 8, 9]);
  });
});
