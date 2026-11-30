import { describe, expect, it } from 'vitest';
import type { AiModelOption } from '../api/admin.api';
import { formatModelPrice, modelFits, modelOptionLabel } from './ai-models';

const model = (extra: Partial<AiModelOption> = {}): AiModelOption => ({
  id: 'google/gemini-3-flash', name: 'Google: Gemini 3 Flash', created: null, contextLength: null,
  promptPrice: 0.3, completionPrice: 2.5, images: true, structuredOutput: true, listed: true, ...extra,
});

describe('formatModelPrice', () => {
  it('shows input and output per million tokens, keeping tiny prices readable', () => {
    expect(formatModelPrice(model())).toBe('$0.30 / $2.50');
    expect(formatModelPrice(model({ promptPrice: 0.0123, completionPrice: 0.15 }))).toBe('$0.012 / $0.15');
  });

  it('says free for a free model and nothing when a price is unknown', () => {
    expect(formatModelPrice(model({ promptPrice: 0, completionPrice: 0 }))).toBe('free');
    expect(formatModelPrice(model({ promptPrice: null }))).toBeNull();
  });
});

describe('modelOptionLabel', () => {
  it('names the model with its id and price, without repeating an id used as the name', () => {
    expect(modelOptionLabel(model())).toBe('Google: Gemini 3 Flash (google/gemini-3-flash) · $0.30 / $2.50');
    expect(modelOptionLabel(model({ name: 'x/y', id: 'x/y', promptPrice: null }))).toBe('x/y');
  });
});

describe('modelFits', () => {
  it('requires every capability any of the tasks needs', () => {
    const textOnly = model({ images: false });
    expect(modelFits(textOnly, [{ images: false, structuredOutput: true }])).toBe(true);
    expect(modelFits(textOnly, [{ images: false, structuredOutput: true }, { images: true, structuredOutput: false }])).toBe(false);
  });
});
