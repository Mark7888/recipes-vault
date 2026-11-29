import { describe, expect, it } from 'vitest';
import parser from './cookpad.parser.js';
import { fixture } from './__fixtures__/load.js';

const URL = 'https://cookpad.com/hu/receptek/26811893';

describe('cookpad parser', async () => {
  const recipe = await parser.parse(fixture('cookpad'), URL);

  it('reads the title, servings and description', () => {
    expect(recipe).toMatchObject({ title: 'Marokkói rakott karfiol', servings: 4, isFallback: false });
    expect(recipe.notes).toMatch(/^Valami melengető/);
  });

  it('uses the amount and unit the site already split out', () => {
    expect(recipe.ingredients).toHaveLength(12);
    expect(recipe.ingredients.slice(0, 2)).toEqual([
      { amount: '1', unit: 'fej', name: 'Hagyma' },
      { amount: '400', unit: 'g', name: 'Darált hús' },
    ]);
    expect(recipe.ingredients).toContainEqual({ amount: '0,25', unit: 'teáskanál', name: 'kurkuma' });
  });

  it('keeps amount text that is not a number with the name', () => {
    // Regression: "ízlés szerint" (to taste) and "szükség szerint" (as needed)
    // were dropped.
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'Só ízlés szerint' });
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'Víz szükség szerint' });
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'tálaláshoz Görög joghurt' });
  });

  it('reads a range as the amount', () => {
    // Regression: "1-2 db" was dropped along with its unit.
    expect(recipe.ingredients).toContainEqual({ amount: '1-2', unit: 'db', name: 'Bio leveskocka' });
  });

  it('numbers the steps', () => {
    expect(recipe.instructions).toHaveLength(9);
    expect(recipe.instructions[8]).toMatchObject({ step: 9, text: 'Tálaláskor is kínálhatunk mellé görög joghurtot.' });
  });

  it('reads the cover image and the keyword tags', () => {
    expect(recipe.imageUrls).toEqual([expect.stringMatching(/^https:\/\/img-global\.cpcdn\.com\/recipes\//)]);
    expect(recipe.tags).toEqual(['rakott karfiol']);
  });
});

describe('cookpad parser: a recipe in parts', async () => {
  const recipe = await parser.parse(fixture('cookpad-grouped'), 'https://cookpad.com/hu/receptek/15562196');

  it('turns the bold heading rows into sections', () => {
    // Regression: "Besamel mártás:" came through as an ingredient.
    expect(recipe.ingredients.filter((e) => 'type' in e)).toEqual([
      { type: 'section', title: 'Besamel mártás' },
      { type: 'section', title: 'TETEJÉRE' },
    ]);
    expect(recipe.ingredients.filter((e) => !('type' in e))).toHaveLength(18);
  });

  it('closes up a range written with spaces', () => {
    expect(recipe.ingredients).toContainEqual({ amount: '20-30', unit: 'dkg', name: 'rizs kb.' });
  });
});
