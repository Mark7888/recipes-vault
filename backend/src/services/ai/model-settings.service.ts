import { z } from 'zod';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import {
  AI_TASKS, TASK_REQUIREMENTS, defaultEntry, getCatalogState, refreshCatalogIfStale, supportsTask,
  type AiTask, type CatalogModel, type CatalogState,
} from './model-catalog.service.js';

/**
 * The admin's model choice, stored in the database so changing it needs no
 * restart. OPENROUTER_MODEL stays the default for anything not picked and the
 * fallback for a pick that is no longer on offer.
 */

const SETTINGS_KEY = 'ai.models';

const pick = z.string().min(1).max(200).nullable();

export const modelSettingsSchema = z.object({
  /** `single` runs every task on one model; `advanced` picks one per task. */
  mode: z.enum(['single', 'advanced']),
  single: pick,
  // Kept while in single mode, so switching back restores them.
  tasks: z.object(Object.fromEntries(AI_TASKS.map((t) => [t, pick])) as Record<AiTask, typeof pick>),
});

export type ModelSettings = z.infer<typeof modelSettingsSchema>;

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  mode: 'single',
  single: null,
  tasks: { chat: null, recipe: null, capture: null, rework: null },
};

let cached: ModelSettings | null = null;

export async function getModelSettings(): Promise<ModelSettings> {
  if (cached) return cached;
  const row = await prisma.appSetting.findUnique({ where: { key: SETTINGS_KEY } });
  const parsed = modelSettingsSchema.safeParse(row?.value);
  if (row && !parsed.success) logger.warn('Stored AI model settings are invalid; using the default model');
  cached = parsed.success ? parsed.data : DEFAULT_MODEL_SETTINGS;
  return cached;
}

export async function saveModelSettings(settings: ModelSettings): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value: settings },
    update: { value: settings },
  });
  cached = settings;
}

/** What the admin picked for a task; null means the default. */
export function pickFor(settings: ModelSettings, task: AiTask): string | null {
  return settings.mode === 'single' ? settings.single : settings.tasks[task];
}

export interface ResolvedModel {
  /** The model requests for this task are sent to. */
  model: string;
  /** The admin's pick, when there is one. */
  picked: string | null;
  /** True when the pick is no longer on offer and the default stands in. */
  unavailable: boolean;
}

/**
 * Turns a pick into the model to call. With no model list yet (OpenRouter was
 * unreachable since start-up) the pick is trusted: the request names the
 * default as its fallback anyway.
 */
export function resolveTaskModel(
  settings: ModelSettings, task: AiTask, offered: CatalogModel[] | null, defaultModel: string
): ResolvedModel {
  const picked = pickFor(settings, task);
  if (!picked || picked === defaultModel) return { model: defaultModel, picked, unavailable: false };
  if (offered === null) return { model: picked, picked, unavailable: false };
  const entry = offered.find((m) => m.id === picked);
  if (entry && supportsTask(entry, task)) return { model: picked, picked, unavailable: false };
  return { model: defaultModel, picked, unavailable: true };
}

/**
 * Why these settings cannot be saved, or null when they can. Only the picks the
 * mode uses are checked: the others are just remembered.
 */
export function validateModelSettings(settings: ModelSettings, offered: CatalogModel[] | null, defaultModel: string): string | null {
  const checks: [string | null, AiTask[]][] = settings.mode === 'single'
    ? [[settings.single, [...AI_TASKS]]]
    : AI_TASKS.map((t) => [settings.tasks[t], [t]]);
  for (const [id, tasks] of checks) {
    if (!id || id === defaultModel) continue;
    if (offered === null) return 'The model list is not available yet. Try again in a moment.';
    const entry = offered.find((m) => m.id === id);
    if (!entry) return `${id} is not on offer. It may have been retired, or OPENROUTER_MODELS no longer matches it.`;
    const missing = tasks.find((t) => !supportsTask(entry, t));
    if (missing) {
      const needs = TASK_REQUIREMENTS[missing];
      const what = needs.images && !entry.images ? 'image input' : 'structured output';
      return `${id} cannot be used for ${missing}: it lacks ${what}.`;
    }
  }
  return null;
}

const warned = new Set<string>();

/** The model a request for this task goes to right now. */
export async function resolveModel(task: AiTask): Promise<string> {
  refreshCatalogIfStale();
  const resolved = resolveTaskModel(await getModelSettings(), task, getCatalogState().offered, env.OPENROUTER_MODEL);
  if (resolved.unavailable && resolved.picked) {
    const key = `${task}:${resolved.picked}`;
    if (!warned.has(key)) {
      warned.add(key);
      logger.warn({ task, picked: resolved.picked }, 'Picked AI model is no longer on offer; using the default model');
    }
  }
  return resolved.model;
}

export interface AiModelsView {
  configured: boolean;
  defaultModel: string;
  patterns: string[];
  catalog: { loaded: boolean; fetchedAt: string | null; error: string | null };
  tasks: ({ key: AiTask } & (typeof TASK_REQUIREMENTS)[AiTask])[];
  models: CatalogModel[];
  settings: ModelSettings;
  effective: Record<AiTask, ResolvedModel>;
}

/** Everything the admin panel's model section shows. */
export async function describeAiModels(configured: boolean, state: CatalogState = getCatalogState()): Promise<AiModelsView> {
  const settings = await getModelSettings();
  const defaultModel = env.OPENROUTER_MODEL;
  return {
    configured,
    defaultModel,
    patterns: env.OPENROUTER_MODELS,
    catalog: { loaded: state.offered !== null, fetchedAt: state.fetchedAt?.toISOString() ?? null, error: state.error },
    tasks: AI_TASKS.map((key) => ({ key, ...TASK_REQUIREMENTS[key] })),
    // Until a list arrives, the default is the one thing that can be offered.
    models: state.offered ?? [defaultEntry(defaultModel)],
    settings,
    effective: Object.fromEntries(
      AI_TASKS.map((t) => [t, resolveTaskModel(settings, t, state.offered, defaultModel)])
    ) as Record<AiTask, ResolvedModel>,
  };
}
