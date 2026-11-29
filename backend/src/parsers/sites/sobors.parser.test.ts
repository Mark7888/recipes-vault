import { describe, expect, it } from 'vitest';
import parser from './sobors.parser.js';
import { fixture } from './__fixtures__/load.js';

const URL = 'https://sobors.hu/receptek/hazi-csirkemellsonka-recept/';

describe('sobors parser', async () => {
  // Regression: after a redesign of the site the parser found nothing at all.
  const recipe = await parser.parse(fixture('sobors'), URL);

  it('reads the recipe name rather than the article headline', () => {
    expect(recipe.title).toBe('Házi csirkemellsonka');
  });

  it('reads times, servings and description from the JSON-LD', () => {
    expect(recipe).toMatchObject({ prepTime: 30, cookTime: 90, servings: 4, isFallback: false });
    expect(recipe.notes).toMatch(/^A házi csirkemellsonka egyszerűen készül/);
  });

  it('uses the amount, unit and name the page already split out', () => {
    expect(recipe.ingredients).toEqual([
      { amount: '700', unit: 'g', name: 'csirkemell' },
      { amount: '1', unit: 'darab', name: 'tojásfehérje' },
      { amount: '50', unit: 'ml', name: 'hideg víz' },
      { amount: '10', unit: 'g', name: 'só' },
      { amount: '1', unit: 'teáskanál', name: 'fokhagymapor' },
      { amount: 'fél', unit: 'teáskanál', name: 'fekete őrölt bors' },
      { amount: '1', unit: 'teáskanál', name: 'hagymakrém' },
      { amount: '1', unit: 'csipetnyi', name: 'szerecsendió' },
    ]);
  });

  it('reads one step per paragraph, without the "Elkészítés:" label', () => {
    expect(recipe.instructions).toHaveLength(5);
    expect(recipe.instructions[0]).toMatchObject({ step: 1, text: expect.stringMatching(/^A húst tisztítsuk meg/) });
    expect(recipe.instructions.some((s) => 'text' in s && /^Elkészítés/.test(s.text))).toBe(false);
  });

  it('takes one copy of the photo and the recipe keywords as tags', () => {
    expect(recipe.imageUrls).toEqual(['https://sobors.hu/neon/media/renditions/40/40929/99c0c40de5538121.jpg']);
    expect(recipe.tags).toEqual(['felvágott', 'csirkemellsonka', 'egyszerű recept', 'húsétel', 'szendvicsalap']);
  });
});

describe('sobors parser: a recipe in parts', async () => {
  const recipe = await parser.parse(fixture('sobors-grouped'), 'https://sobors.hu/receptek/bekebeli-somloi-galuska-recept/');

  it('puts every list of ingredients under its sub-title', () => {
    expect(recipe.ingredients.filter((e) => 'type' in e).map((e) => ('title' in e ? e.title : ''))).toEqual([
      'Fehér piskóta', 'Kakaós piskóta', 'Diós piskóta', 'Szirup', 'Krém', 'Összerakás',
    ]);
    expect(recipe.ingredients.filter((e) => !('type' in e))).toHaveLength(31);
  });

  it('turns an all-bold paragraph into a heading and numbers the steps across them', () => {
    const outline = recipe.instructions.map((e) => ('type' in e ? `# ${e.title}` : e.step));
    expect(outline).toEqual([
      '# Fehér piskóta', 1, 2, 3, 4, 5,
      '# Kakaós piskóta', 6,
      '# Diós piskóta', 7,
      '# Szirup', 8,
      '# Krém', 9,
      '# Összerakás', 10, 11,
      '# Tálalás', 12,
      '# Így is lehet', 13,
    ]);
  });
});
