import { describe, expect, it } from 'vitest';
import type { InstructionEntry } from '../types';
import { ingredientsOf, isSection, renumberSteps, stepsOf } from './sections';

const heading = { type: 'section' as const, title: 'For the dough' };

describe('sections', () => {
  it('recognizes headings', () => {
    expect(isSection(heading)).toBe(true);
    expect(isSection({ amount: '1', unit: '', name: 'egg' })).toBe(false);
    expect(isSection(undefined)).toBe(false);
  });

  it('leaves headings out of ingredients and steps', () => {
    expect(ingredientsOf([heading, { amount: '1', unit: '', name: 'egg' }])).toEqual([{ amount: '1', unit: '', name: 'egg' }]);
    expect(stepsOf([heading, { step: 1, text: 'Mix.' }])).toEqual([{ step: 1, text: 'Mix.' }]);
  });

  it('numbers steps 1..n across headings', () => {
    const entries: InstructionEntry[] = [{ step: 4, text: 'a' }, heading, { step: 9, text: 'b' }];
    expect(renumberSteps(entries)).toEqual([{ step: 1, text: 'a' }, heading, { step: 2, text: 'b' }]);
  });
});
