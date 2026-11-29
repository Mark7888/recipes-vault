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

  it('splits ingredient lines into amount, unit and name', () => {
    expect(recipe.ingredients).toEqual([
      { amount: '20', unit: 'dkg', name: 'Liszt' },
      { amount: '2', unit: 'db', name: 'Tojás' },
      { amount: '3', unit: 'dl', name: 'Tej' },
      { amount: '2', unit: 'dl', name: 'szénsavas ásványvíz' },
      { amount: '1', unit: 'csipet', name: 'Só' },
      { amount: '0.75', unit: 'dl', name: 'Olaj' },
      { amount: '', unit: '', name: 'kevés Olaj' },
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
