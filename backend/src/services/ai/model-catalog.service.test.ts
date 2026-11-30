import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compileModelPatterns, mapOpenRouterModel, offeredModels, supportsTask, type CatalogModel,
} from './model-catalog.service.js';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));

const model = (id: string, extra: Partial<CatalogModel> = {}): CatalogModel => ({
  id, name: id, created: null, contextLength: null, promptPrice: null, completionPrice: null,
  images: true, structuredOutput: true, listed: true, ...extra,
});

describe('compileModelPatterns', () => {
  it('matches whole ids with * and ?, ignoring case', () => {
    const matches = compileModelPatterns(['google/gemini-*-flash*', 'anthropic/claude-haiku-4.?']);
    expect(matches('google/gemini-3.5-flash')).toBe(true);
    expect(matches('google/gemini-3.1-flash-lite')).toBe(true);
    expect(matches('Google/Gemini-3-Flash')).toBe(true);
    expect(matches('google/gemini-3-pro')).toBe(false);
    expect(matches('xgoogle/gemini-3-flash')).toBe(false);
    expect(matches('anthropic/claude-haiku-4.5')).toBe(true);
    expect(matches('anthropic/claude-haiku-4.55')).toBe(false);
  });

  it('treats regex characters in a pattern literally', () => {
    const matches = compileModelPatterns(['openai/gpt-5.1']);
    expect(matches('openai/gpt-5.1')).toBe(true);
    expect(matches('openai/gpt-501')).toBe(false);
  });

  it('takes ids back out with !, wherever the exclusion stands', () => {
    const matches = compileModelPatterns(['!*:free', 'google/gemini-*', '!*-image*']);
    expect(matches('google/gemini-3-flash')).toBe(true);
    expect(matches('google/gemini-3-flash:free')).toBe(false);
    expect(matches('google/gemini-3-flash-image-preview')).toBe(false);
  });

  it('matches nothing with only exclusions', () => {
    expect(compileModelPatterns(['!*:free'])('google/gemini-3-flash')).toBe(false);
  });
});

describe('mapOpenRouterModel', () => {
  it('reads capabilities and converts prices to USD per million tokens', () => {
    expect(mapOpenRouterModel({
      id: 'google/gemini-3-flash',
      name: 'Google: Gemini 3 Flash',
      created: 1760000000,
      context_length: 1048576,
      pricing: { prompt: '0.0000003', completion: '0.0000025' },
      architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
      supported_parameters: ['max_tokens', 'structured_outputs'],
    })).toEqual({
      id: 'google/gemini-3-flash', name: 'Google: Gemini 3 Flash', created: 1760000000, contextLength: 1048576,
      promptPrice: 0.3, completionPrice: 2.5, images: true, structuredOutput: true, listed: true,
    });
  });

  it('counts a plain response_format as structured output, and leaves variable prices unknown', () => {
    const mapped = mapOpenRouterModel({
      id: 'openrouter/auto', pricing: { prompt: '-1', completion: '-1' }, supported_parameters: ['response_format'],
    });
    expect(mapped).toMatchObject({ name: 'openrouter/auto', promptPrice: null, images: false, structuredOutput: true });
  });

  it('drops entries without an id or that cannot answer in text', () => {
    expect(mapOpenRouterModel({ name: 'nameless' })).toBeNull();
    expect(mapOpenRouterModel({ id: 'x/image-only', architecture: { output_modalities: ['image'] } })).toBeNull();
  });
});

describe('supportsTask', () => {
  it('asks image input of the chat and structured output of the extractions', () => {
    const textOnly = model('a/text', { images: false });
    const noSchema = model('a/plain', { structuredOutput: false });
    expect(supportsTask(textOnly, 'chat')).toBe(false);
    expect(supportsTask(textOnly, 'capture')).toBe(true);
    expect(supportsTask(textOnly, 'recipe')).toBe(false);
    expect(supportsTask(noSchema, 'chat')).toBe(true);
    expect(supportsTask(noSchema, 'rework')).toBe(false);
  });
});

describe('offeredModels', () => {
  const catalog = [
    model('google/gemini-2-flash', { created: 100 }),
    model('google/gemini-3-flash', { created: 300 }),
    model('google/gemini-3-pro', { created: 400 }),
    model('google/gemini-3.1-flash-lite', { created: 200, images: false }),
  ];

  it('offers the default first, then the matches newest first', () => {
    const ids = offeredModels(catalog, ['google/gemini-*-flash*'], 'google/gemini-3.1-flash-lite').map((m) => m.id);
    expect(ids).toEqual(['google/gemini-3.1-flash-lite', 'google/gemini-3-flash', 'google/gemini-2-flash']);
  });

  it('counts the default as fit for every task, as it is the fallback for all of them', () => {
    const [head] = offeredModels(catalog, ['x/*'], 'google/gemini-3.1-flash-lite');
    expect(head).toMatchObject({ id: 'google/gemini-3.1-flash-lite', images: true, listed: true });
  });

  it('keeps a default that OpenRouter does not list, marked as unlisted', () => {
    expect(offeredModels(catalog, ['google/*'], 'my/custom')[0]).toMatchObject({ id: 'my/custom', listed: false });
  });

  it('offers only the default without patterns', () => {
    expect(offeredModels(catalog, [], 'google/gemini-3-pro').map((m) => m.id)).toEqual(['google/gemini-3-pro']);
  });
});

describe('the cached list', () => {
  afterEach(() => {
    delete process.env.OPENROUTER_MODELS;
    vi.resetModules();
  });

  async function load(patterns: string) {
    process.env.OPENROUTER_MODELS = patterns;
    vi.resetModules();
    const axios = (await import('axios')).default;
    vi.mocked(axios.get).mockReset();
    const service = await import('./model-catalog.service.js');
    const { logger } = await import('../../lib/logger.js');
    vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    vi.spyOn(logger, 'info').mockImplementation(() => logger);
    return { get: vi.mocked(axios.get), service };
  }

  it('fetches nothing without patterns', async () => {
    const { get, service } = await load('');
    await service.refreshCatalog();
    expect(get).not.toHaveBeenCalled();
    expect(service.getCatalogState().offered).toHaveLength(1);
  });

  it('has no list until the first fetch, and keeps the last good one when a fetch fails', async () => {
    const { get, service } = await load('google/*');
    expect(service.getCatalogState().offered).toBeNull();

    get.mockResolvedValueOnce({ data: { data: [{ id: 'google/gemini-3-flash' }] } });
    await service.refreshCatalog();
    expect(service.getCatalogState().offered?.map((m) => m.id)).toContain('google/gemini-3-flash');

    get.mockRejectedValueOnce(new Error('socket hang up'));
    await service.refreshCatalog();
    const state = service.getCatalogState();
    expect(state.error).toBe('socket hang up');
    expect(state.offered?.map((m) => m.id)).toContain('google/gemini-3-flash');
  });

  it('shares one fetch between concurrent refreshes', async () => {
    const { get, service } = await load('google/*');
    get.mockResolvedValue({ data: { data: [] } });
    await Promise.all([service.refreshCatalog(), service.refreshCatalog()]);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
