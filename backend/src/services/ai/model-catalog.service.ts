import axios from 'axios';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';

/**
 * The models an admin may pick from: OpenRouter's live model list, narrowed to
 * the OPENROUTER_MODELS globs and to what each assistant task needs. Kept in
 * memory and refreshed in the background, so a model OpenRouter adds shows up
 * in the admin panel without a restart.
 */

/** The jobs the assistant does, each of which can run on its own model. */
export const AI_TASKS = ['chat', 'recipe', 'capture', 'rework'] as const;
export type AiTask = (typeof AI_TASKS)[number];

export interface TaskRequirements {
  /** Users attach screenshots, so the model has to read images. */
  images: boolean;
  /** The reply is parsed against the recipe JSON schema. */
  structuredOutput: boolean;
}

export const TASK_REQUIREMENTS: Record<AiTask, TaskRequirements> = {
  chat: { images: true, structuredOutput: false },
  // Saving a chat replays its turns, screenshots included.
  recipe: { images: true, structuredOutput: true },
  capture: { images: false, structuredOutput: true },
  rework: { images: false, structuredOutput: true },
};

export interface CatalogModel {
  id: string;
  name: string;
  /** Release time as a Unix timestamp, when OpenRouter gives one. */
  created: number | null;
  contextLength: number | null;
  /** USD per million tokens; null when OpenRouter prices it per request or variably. */
  promptPrice: number | null;
  completionPrice: number | null;
  images: boolean;
  structuredOutput: boolean;
  /** False for OPENROUTER_MODEL when OpenRouter's list does not have it. */
  listed: boolean;
}

/** The part of an entry of `GET /models` this module reads. */
interface OpenRouterModel {
  id?: unknown;
  name?: unknown;
  created?: unknown;
  context_length?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown };
  architecture?: { input_modalities?: unknown; output_modalities?: unknown };
  supported_parameters?: unknown;
}

const REFRESH_AFTER_MS = 60 * 60 * 1000;
// A failed fetch is retried sooner than a good list goes stale, but not on
// every request while OpenRouter is down.
const RETRY_AFTER_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;

/**
 * Compiles OPENROUTER_MODELS into a matcher. `*` matches any run of characters
 * and `?` one, case-insensitively and against the whole id; a pattern that
 * starts with `!` takes matching ids back out, whatever its position.
 */
export function compileModelPatterns(patterns: string[]): (id: string) => boolean {
  const toRegExp = (glob: string) =>
    new RegExp(
      '^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$',
      'i'
    );
  const include = patterns.filter((p) => !p.startsWith('!')).map(toRegExp);
  const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => toRegExp(p.slice(1)));
  return (id) => include.some((re) => re.test(id)) && !exclude.some((re) => re.test(id));
}

function perMillion(raw: unknown): number | null {
  const value = typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : NaN;
  // OpenRouter marks variable pricing (its auto router) with a negative price.
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 1_000_000 * 10_000) / 10_000;
}

const strings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []);

/** Maps one entry of OpenRouter's list; null for one that cannot answer in text. */
export function mapOpenRouterModel(raw: OpenRouterModel): CatalogModel | null {
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const outputs = strings(raw.architecture?.output_modalities);
  if (outputs.length > 0 && !outputs.includes('text')) return null;
  const params = strings(raw.supported_parameters);
  return {
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name ? raw.name : raw.id,
    created: typeof raw.created === 'number' ? raw.created : null,
    contextLength: typeof raw.context_length === 'number' ? raw.context_length : null,
    promptPrice: perMillion(raw.pricing?.prompt),
    completionPrice: perMillion(raw.pricing?.completion),
    images: strings(raw.architecture?.input_modalities).includes('image'),
    structuredOutput: params.includes('structured_outputs') || params.includes('response_format'),
    listed: true,
  };
}

export function supportsTask(model: CatalogModel, task: AiTask): boolean {
  const needs = TASK_REQUIREMENTS[task];
  return (!needs.images || model.images) && (!needs.structuredOutput || model.structuredOutput);
}

/** OPENROUTER_MODEL as an entry, for when OpenRouter's list is missing or lacks it. */
export function defaultEntry(defaultId: string): CatalogModel {
  // The operator has vouched for it, and it is the fallback anyway, so it is
  // taken to do everything the assistant asks of it.
  return {
    id: defaultId, name: defaultId, created: null, contextLength: null,
    promptPrice: null, completionPrice: null, images: true, structuredOutput: true, listed: false,
  };
}

/**
 * The models on offer: the default first, then whatever in the catalog matches
 * the patterns, newest first. The default counts as supporting every task, as
 * it is what every pick falls back to.
 */
export function offeredModels(catalog: CatalogModel[], patterns: string[], defaultId: string): CatalogModel[] {
  const listedDefault = catalog.find((m) => m.id === defaultId);
  const head = listedDefault ? { ...listedDefault, images: true, structuredOutput: true } : defaultEntry(defaultId);
  if (patterns.length === 0) return [head];
  const matches = compileModelPatterns(patterns);
  const rest = catalog
    .filter((m) => m.id !== defaultId && matches(m.id))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0) || a.id.localeCompare(b.id));
  return [head, ...rest];
}

// ── The cached list ──

let catalog: CatalogModel[] | null = null;
let fetchedAt: Date | null = null;
let lastError: string | null = null;
let lastAttempt = 0;
let inflight: Promise<void> | null = null;

async function fetchCatalog(): Promise<void> {
  lastAttempt = Date.now();
  try {
    // A public endpoint: the API key is not needed and so not sent.
    const response = await axios.get<{ data?: OpenRouterModel[] }>(`${env.OPENROUTER_BASE_URL}/models`, {
      timeout: FETCH_TIMEOUT_MS,
      maxContentLength: 20 * 1024 * 1024,
    });
    const entries = response.data?.data;
    if (!Array.isArray(entries)) throw new Error('response has no model list');
    catalog = entries.map(mapOpenRouterModel).filter((m): m is CatalogModel => m !== null);
    fetchedAt = new Date();
    lastError = null;
    logger.info({ models: catalog.length }, 'Fetched the OpenRouter model list');
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    // The previous list, if any, stays in use.
    logger.warn({ message: lastError }, 'Could not fetch the OpenRouter model list');
  }
}

/**
 * Fetches the list now (deduplicated with a fetch already under way). Without
 * patterns there is nothing to choose between, so nothing is fetched.
 */
export async function refreshCatalog(): Promise<void> {
  if (env.OPENROUTER_MODELS.length === 0) return;
  inflight ??= fetchCatalog().finally(() => { inflight = null; });
  await inflight;
}

/** Starts a background refresh when the list is stale; never waits for it. */
export function refreshCatalogIfStale(): void {
  if (env.OPENROUTER_MODELS.length === 0 || inflight) return;
  const wait = catalog && !lastError ? REFRESH_AFTER_MS : RETRY_AFTER_MS;
  if (lastAttempt > 0 && Date.now() - lastAttempt < wait) return;
  void refreshCatalog();
}

export interface CatalogState {
  /** The models on offer, or null while patterns are set but no list has arrived yet. */
  offered: CatalogModel[] | null;
  fetchedAt: Date | null;
  error: string | null;
}

export function getCatalogState(): CatalogState {
  const patterns = env.OPENROUTER_MODELS;
  const offered = patterns.length === 0 || catalog
    ? offeredModels(catalog ?? [], patterns, env.OPENROUTER_MODEL)
    : null;
  return { offered, fetchedAt, error: lastError };
}
