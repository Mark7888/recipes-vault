import { describe, expect, it, vi } from 'vitest';
import type { CatalogModel } from './model-catalog.service.js';

vi.mock('../../lib/prisma.js', () => ({
  prisma: { appSetting: { findUnique: vi.fn(), upsert: vi.fn() } },
}));

const { DEFAULT_MODEL_SETTINGS, resolveTaskModel, validateModelSettings, getModelSettings, modelSettingsSchema } =
  await import('./model-settings.service.js');
const { prisma } = await import('../../lib/prisma.js');

const DEFAULT = 'google/gemini-3.1-flash-lite';

const model = (id: string, extra: Partial<CatalogModel> = {}): CatalogModel => ({
  id, name: id, created: null, contextLength: null, promptPrice: null, completionPrice: null,
  images: true, structuredOutput: true, listed: true, ...extra,
});

const offered = [
  model(DEFAULT),
  model('google/gemini-3-flash'),
  model('deepseek/text-only', { images: false }),
];

const single = (id: string | null) => ({ ...DEFAULT_MODEL_SETTINGS, mode: 'single' as const, single: id });
const advanced = (tasks: Partial<typeof DEFAULT_MODEL_SETTINGS.tasks>) => ({
  ...DEFAULT_MODEL_SETTINGS, mode: 'advanced' as const, tasks: { ...DEFAULT_MODEL_SETTINGS.tasks, ...tasks },
});

describe('resolveTaskModel', () => {
  it('uses the default when nothing is picked', () => {
    expect(resolveTaskModel(DEFAULT_MODEL_SETTINGS, 'chat', offered, DEFAULT)).toEqual({ model: DEFAULT, picked: null, unavailable: false });
  });

  it('uses the single pick for every task in single mode, ignoring per-task picks', () => {
    const settings = { ...single('google/gemini-3-flash'), tasks: { ...DEFAULT_MODEL_SETTINGS.tasks, chat: 'deepseek/text-only' } };
    expect(resolveTaskModel(settings, 'chat', offered, DEFAULT).model).toBe('google/gemini-3-flash');
    expect(resolveTaskModel(settings, 'rework', offered, DEFAULT).model).toBe('google/gemini-3-flash');
  });

  it('uses each task its own pick in advanced mode, the default where none is set', () => {
    const settings = advanced({ capture: 'deepseek/text-only' });
    expect(resolveTaskModel(settings, 'capture', offered, DEFAULT).model).toBe('deepseek/text-only');
    expect(resolveTaskModel(settings, 'chat', offered, DEFAULT).model).toBe(DEFAULT);
  });

  it('falls back to the default for a pick that is no longer on offer', () => {
    expect(resolveTaskModel(single('google/gemini-2-flash'), 'chat', offered, DEFAULT))
      .toEqual({ model: DEFAULT, picked: 'google/gemini-2-flash', unavailable: true });
  });

  it('falls back to the default for a pick that cannot do the task', () => {
    expect(resolveTaskModel(advanced({ chat: 'deepseek/text-only' }), 'chat', offered, DEFAULT))
      .toMatchObject({ model: DEFAULT, unavailable: true });
  });

  it('trusts the pick while no model list has arrived yet', () => {
    expect(resolveTaskModel(single('google/gemini-2-flash'), 'chat', null, DEFAULT).model).toBe('google/gemini-2-flash');
  });
});

describe('validateModelSettings', () => {
  it('accepts picks on offer that can do their tasks, and the default always', () => {
    expect(validateModelSettings(single('google/gemini-3-flash'), offered, DEFAULT)).toBeNull();
    expect(validateModelSettings(advanced({ capture: 'deepseek/text-only', rework: 'deepseek/text-only' }), offered, DEFAULT)).toBeNull();
    expect(validateModelSettings(single(DEFAULT), null, DEFAULT)).toBeNull();
  });

  it('refuses a model that is not on offer', () => {
    expect(validateModelSettings(single('openai/gpt-5'), offered, DEFAULT)).toMatch(/not on offer/);
  });

  it('refuses a model without image input as the single model, since the chat takes screenshots', () => {
    expect(validateModelSettings(single('deepseek/text-only'), offered, DEFAULT)).toMatch(/chat.*image input/);
  });

  it('refuses a model without image input for saving a chat', () => {
    expect(validateModelSettings(advanced({ recipe: 'deepseek/text-only' }), offered, DEFAULT)).toMatch(/recipe/);
  });

  it('checks only the picks the mode uses', () => {
    const settings = { ...single(null), tasks: { ...DEFAULT_MODEL_SETTINGS.tasks, chat: 'retired/model' } };
    expect(validateModelSettings(settings, offered, DEFAULT)).toBeNull();
  });

  it('refuses a pick while the model list is unavailable', () => {
    expect(validateModelSettings(single('google/gemini-3-flash'), null, DEFAULT)).toMatch(/not available yet/);
  });
});

describe('getModelSettings', () => {
  it('falls back to the defaults when the stored value is not valid', async () => {
    vi.mocked(prisma.appSetting.findUnique).mockResolvedValue({ key: 'ai.models', value: { mode: 'weird' }, updatedAt: new Date() });
    const { logger } = await import('../../lib/logger.js');
    vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    await expect(getModelSettings()).resolves.toEqual(DEFAULT_MODEL_SETTINGS);
  });
});

describe('modelSettingsSchema', () => {
  it('requires every task to be present', () => {
    expect(modelSettingsSchema.safeParse({ mode: 'advanced', single: null, tasks: { chat: null } }).success).toBe(false);
    expect(modelSettingsSchema.safeParse(advanced({ chat: 'a/b' })).success).toBe(true);
  });
});
