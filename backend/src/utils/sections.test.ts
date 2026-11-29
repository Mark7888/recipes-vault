import { describe, expect, it } from 'vitest';
import type { IngredientEntry, InstructionEntry } from '../types/index.js';
import { ingredientsOf, isSection, makeSection, renumberSteps, stepsOf } from './sections.js';

const heading = makeSection('For the dough');

describe('sections', () => {
  it('recognizes a heading, and nothing else, as a section', () => {
    expect(isSection(heading)).toBe(true);
    expect(isSection({ amount: '1', unit: '', name: 'egg' })).toBe(false);
    expect(isSection({ step: 1, text: 'Mix.' })).toBe(false);
    expect(isSection(null)).toBe(false);
    expect(isSection(undefined)).toBe(false);
  });

  it('leaves the headings out of the ingredients and the steps', () => {
    const ingredients: IngredientEntry[] = [heading, { amount: '1', unit: '', name: 'egg' }, makeSection('Filling'), { amount: '', unit: '', name: 'jam' }];
    expect(ingredientsOf(ingredients).map((i) => i.name)).toEqual(['egg', 'jam']);
    expect(stepsOf([heading, { step: 1, text: 'Mix.' }]).map((s) => s.text)).toEqual(['Mix.']);
  });

  it('numbers the steps 1..n across headings, which take no number', () => {
    const entries: InstructionEntry[] = [heading, { step: 7, text: 'Mix.' }, makeSection('Bake'), { step: 3, text: 'Bake.' }, { step: 3, text: 'Cool.' }];
    expect(renumberSteps(entries)).toEqual([
      heading,
      { step: 1, text: 'Mix.' },
      { type: 'section', title: 'Bake' },
      { step: 2, text: 'Bake.' },
      { step: 3, text: 'Cool.' },
    ]);
  });

  it('does not change the list it was given', () => {
    const entries: InstructionEntry[] = [{ step: 5, text: 'Mix.' }];
    renumberSteps(entries);
    expect(entries).toEqual([{ step: 5, text: 'Mix.' }]);
  });
});
