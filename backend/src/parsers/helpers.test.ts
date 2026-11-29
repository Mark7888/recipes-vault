import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';
import {
  findJsonLdRecipe,
  jsonLdImages,
  jsonLdInstructions,
  jsonLdTags,
  parseDuration,
  parseServings,
  splitIngredient,
} from './helpers.js';

const page = (...blocks: string[]) =>
  cheerio.load(`<html><head>${blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join('')}</head></html>`);

describe('findJsonLdRecipe', () => {
  it('finds a Recipe at the top level', () => {
    expect(findJsonLdRecipe(page('{"@type":"Recipe","name":"A"}'))?.name).toBe('A');
  });

  it('finds a Recipe in an @graph', () => {
    const json = JSON.stringify({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Recipe', name: 'B' }] });
    expect(findJsonLdRecipe(page(json))?.name).toBe('B');
  });

  it('finds a Recipe in a top-level array', () => {
    expect(findJsonLdRecipe(page('[{"@type":"Organization"},{"@type":"Recipe","name":"C"}]'))?.name).toBe('C');
  });

  it('accepts a list of types that includes Recipe', () => {
    expect(findJsonLdRecipe(page('{"@type":["Recipe","NewsArticle"],"name":"D"}'))?.name).toBe('D');
  });

  it('skips a broken block and keeps looking', () => {
    expect(findJsonLdRecipe(page('{not json', '{"@type":"Article"}', '{"@type":"Recipe","name":"E"}'))?.name).toBe('E');
  });

  it('answers null when there is no Recipe', () => {
    expect(findJsonLdRecipe(page('{"@type":"Article"}'))).toBeNull();
    expect(findJsonLdRecipe(cheerio.load('<p>no data</p>'))).toBeNull();
  });
});

describe('parseDuration', () => {
  it.each([
    ['PT45M', 45],
    ['PT1H', 60],
    ['PT1H30M', 90],
    ['PT90M', 90],
    ['PT20M30S', 20],
    ['P1DT2H', 1560],
    ['pt15m', 15],
  ])('reads %s as %i minutes', (iso, minutes) => {
    expect(parseDuration(iso)).toBe(minutes);
  });

  it.each(['PT0M', 'PT0H0M', '', '45 minutes', 'P1Y', undefined, 30])('has no duration for %j', (value) => {
    expect(parseDuration(value)).toBeUndefined();
  });
});

describe('parseServings', () => {
  it.each([
    [4, 4],
    ['4', 4],
    ['4 adag', 4],
    ['4 személyre', 4],
    ['Serves 6', 6],
    [['4', '4 servings'], 4],
    [['servings', '8 adag'], 8],
  ])('reads %j as %i', (value, servings) => {
    expect(parseServings(value)).toBe(servings);
  });

  it.each([0, -2, '', 'some', [], null, undefined])('has no servings for %j', (value) => {
    expect(parseServings(value)).toBeUndefined();
  });
});

describe('jsonLdImages', () => {
  it('reads every shape `image` comes in, once each', () => {
    expect(jsonLdImages('https://x/a.jpg')).toEqual(['https://x/a.jpg']);
    expect(jsonLdImages({ '@type': 'ImageObject', url: 'https://x/b.jpg' })).toEqual(['https://x/b.jpg']);
    expect(jsonLdImages({ contentUrl: 'https://x/c.jpg' })).toEqual(['https://x/c.jpg']);
    expect(jsonLdImages(['https://x/a.jpg', { url: 'https://x/b.jpg' }, 'https://x/a.jpg', '', null])).toEqual([
      'https://x/a.jpg',
      'https://x/b.jpg',
    ]);
    expect(jsonLdImages(undefined)).toEqual([]);
  });
});

describe('jsonLdInstructions', () => {
  it('splits a block of text into numbered steps', () => {
    expect(jsonLdInstructions('Mix.\n\n  Bake.  \n')).toEqual([
      { step: 1, text: 'Mix.' },
      { step: 2, text: 'Bake.' },
    ]);
  });

  it('reads strings and HowToSteps, skipping empty ones', () => {
    expect(jsonLdInstructions(['Mix.', { '@type': 'HowToStep', text: ' Bake. ' }, { '@type': 'HowToStep', text: '' }, '  '])).toEqual([
      { step: 1, text: 'Mix.' },
      { step: 2, text: 'Bake.' },
    ]);
  });

  it('falls back to a step name when it has no text', () => {
    expect(jsonLdInstructions([{ '@type': 'HowToStep', name: 'Rest overnight.' }])).toEqual([{ step: 1, text: 'Rest overnight.' }]);
  });

  it('turns HowToSections into headings and numbers steps across them', () => {
    expect(
      jsonLdInstructions([
        { '@type': 'HowToSection', name: 'Dough', itemListElement: [{ text: 'Knead.' }, { text: 'Rest.' }] },
        { '@type': 'HowToSection', name: 'Filling', itemListElement: [{ text: 'Mix.' }] },
        'Assemble.',
      ]),
    ).toEqual([
      { type: 'section', title: 'Dough' },
      { step: 1, text: 'Knead.' },
      { step: 2, text: 'Rest.' },
      { type: 'section', title: 'Filling' },
      { step: 3, text: 'Mix.' },
      { step: 4, text: 'Assemble.' },
    ]);
  });

  it('leaves out a section with no steps in it', () => {
    expect(jsonLdInstructions([{ '@type': 'HowToSection', name: 'Empty', itemListElement: [] }, 'Go.'])).toEqual([
      { step: 1, text: 'Go.' },
    ]);
  });

  it('has nothing for missing data', () => {
    expect(jsonLdInstructions(undefined)).toEqual([]);
    expect(jsonLdInstructions({})).toEqual([]);
  });
});

describe('jsonLdTags', () => {
  it('reads a comma-separated string or a list, lowercased and de-duplicated', () => {
    expect(jsonLdTags('Leves, Magyar ,leves,')).toEqual(['leves', 'magyar']);
    expect(jsonLdTags(['Desszert', 'desszert', 'Torta'])).toEqual(['desszert', 'torta']);
    expect(jsonLdTags(undefined)).toEqual([]);
  });
});

describe('splitIngredient', () => {
  it.each([
    ['80g liszt', { amount: '80', unit: 'g', name: 'liszt' }],
    ['2 db alma', { amount: '2', unit: 'db', name: 'alma' }],
    ['1 teáskanál őrölt fahéj', { amount: '1', unit: 'teáskanál', name: 'őrölt fahéj' }],
    ['0,5 l tej', { amount: '0,5', unit: 'l', name: 'tej' }],
    ['1.5 dl tejszín', { amount: '1.5', unit: 'dl', name: 'tejszín' }],
    ['1/2 csokor petrezselyem', { amount: '1/2', unit: 'csokor', name: 'petrezselyem' }],
    ['½ citrom', { amount: '½', unit: '', name: 'citrom' }],
    ['2-3 gerezd fokhagyma', { amount: '2-3', unit: 'gerezd', name: 'fokhagyma' }],
    ['fél teáskanál bors', { amount: 'fél', unit: 'teáskanál', name: 'bors' }],
    ['3 tojás', { amount: '3', unit: '', name: 'tojás' }],
    ['  2   db    alma ', { amount: '2', unit: 'db', name: 'alma' }],
  ])('splits %j', (line, expected) => {
    expect(splitIngredient(line)).toEqual(expected);
  });

  it.each(['só', 'kevés olaj', 'ízlés szerint bors', 'felvert tojás'])('keeps %j, which has no amount, as a name', (line) => {
    expect(splitIngredient(line)).toEqual({ amount: '', unit: '', name: line });
  });
});
