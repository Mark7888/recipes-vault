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

  it('leaves ingredients without an amount as name only', () => {
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'Só' });
    expect(recipe.ingredients).toContainEqual({ amount: '', unit: '', name: 'tálaláshoz Görög joghurt' });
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
