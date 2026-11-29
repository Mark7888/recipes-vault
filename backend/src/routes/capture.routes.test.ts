import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => ({ prisma: {} }));

const { isCaptureIncomplete } = await import('./capture.routes.js');

const ingredient = { amount: '1', unit: '', name: 'egg' };
const step = { step: 1, text: 'Boil.' };
const heading = { type: 'section', title: 'For the dough' };

describe('isCaptureIncomplete', () => {
  it('is complete with at least one ingredient and one step', () => {
    expect(isCaptureIncomplete({ ingredients: [ingredient], instructions: [step] })).toBe(false);
    expect(isCaptureIncomplete({ ingredients: [heading, ingredient], instructions: [heading, step] })).toBe(false);
  });

  it('is incomplete without ingredients or without steps', () => {
    expect(isCaptureIncomplete({ ingredients: [], instructions: [step] })).toBe(true);
    expect(isCaptureIncomplete({ ingredients: [ingredient], instructions: [] })).toBe(true);
    expect(isCaptureIncomplete({ ingredients: [], instructions: [] })).toBe(true);
  });

  it('does not count section headings as content', () => {
    expect(isCaptureIncomplete({ ingredients: [heading], instructions: [step] })).toBe(true);
    expect(isCaptureIncomplete({ ingredients: [ingredient], instructions: [heading] })).toBe(true);
  });
});
