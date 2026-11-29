import { describe, expect, it } from 'vitest';
import parser from './receptneked.parser.js';
import { fixture } from './__fixtures__/load.js';

const URL = 'https://receptneked.hu/sutes-nelkul/bounty-golyo/';

describe('receptneked parser', async () => {
  // Regression: after a redesign of the site the parser found only the title.
  const recipe = await parser.parse(fixture('receptneked'), URL);

  it('reads the title, times, servings, description and image', () => {
    expect(recipe).toMatchObject({
      title: 'Bounty golyó',
      prepTime: 35,
      cookTime: 5,
      servings: 10,
      imageUrls: ['https://receptneked.hu/wp-content/uploads/2014/12/bounty.jpg'],
      isFallback: false,
    });
    expect(recipe.notes).toMatch(/^A Bounty golyó kókuszos-mascarponés/);
  });

  it('splits the ingredient lines into amount, unit and name', () => {
    expect(recipe.ingredients).toEqual([
      { amount: '20', unit: 'dkg', name: 'kókuszreszelék' },
      { amount: '10', unit: 'dkg', name: 'porcukor' },
      { amount: '2', unit: 'csomag', name: 'vaníliás cukor' },
      { amount: '10', unit: 'dkg', name: 'mascarpone' },
      { amount: '1', unit: 'tábla', name: 'csokoládé (60%-os)' },
    ]);
  });

  it('keeps the step sections as headings and numbers the steps across them', () => {
    expect(recipe.instructions.map((e) => ('type' in e ? `# ${e.title}` : e.step))).toEqual([
      '# A kókuszos massza összeállítása', 1,
      '# Formázás és dermesztés', 2,
      '# Csokoládébevonás', 3, 4,
      '# Tárolás és csomagolás', 5,
      '# Tipp', 6,
    ]);
  });

  it('uses the recipe categories as tags', () => {
    expect(recipe.tags).toEqual(['kókuszgolyó receptek', 'sütés nélküli receptek', 'desszert']);
  });
});
