import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { AiError, aiErrors } from '../services/ai/ai-errors.js';
import { continueChat, extractRecipe, extractRecipeFromPage, reworkRecipe } from '../services/ai/recipe-assistant.service.js';
import { isAiConfigured, type ChatMessage } from '../services/ai/openrouter.service.js';
import { resolveModel } from '../services/ai/model-settings.service.js';
import { createRecipe, getRecipeById, setRecipeTags, updateRecipe } from '../services/recipes.service.js';
import { findOrCreateTags } from '../services/tags.service.js';
import { fetchPage, parseHtml } from '../services/parser-dispatch.service.js';
import { extractPageText } from '../services/page-text.service.js';
import { downloadImagesInBackground } from '../services/image-storage.service.js';
import { AI_LANGUAGES, DEFAULT_AI_LANGUAGE } from '../services/ai/languages.js';
import {
  aiCaptureSchema,
  aiLanguageSchema,
  aiReworkSchema,
  conversationSchema,
  MAX_IMAGES_TOTAL,
} from '../schemas/ai.schema.js';
import { isSection } from '../utils/sections.js';
import type { AiRequest, AuthenticatedRequest, IngredientEntry, InstructionEntry } from '../types/index.js';

// Below this there is nothing on the page worth spending a request on — the
// page needs JavaScript, or a login, or simply is not a recipe.
const MIN_PAGE_CHARS = 200;

function sendAiError(res: Response, err: unknown): void {
  if (err instanceof AiError) {
    // The browser gets the code and a friendly message; the detail behind it
    // only ever reaches the log, so this is where the operator finds it.
    const fields = { code: err.code, status: err.status, detail: err.detail };
    if (err.status >= 500) logger.error(fields, 'AI request failed');
    else logger.warn(fields, 'AI request refused');
    res.status(err.status).json(err.toResponseBody());
    return;
  }
  logger.error({ err }, 'Unexpected AI failure');
  const fallback = aiErrors.badResponse((err as Error)?.message);
  res.status(fallback.status).json(fallback.toResponseBody());
}

/**
 * Validates the replayed conversation. Assistant turns never carry images, and
 * a turn with neither text nor an image is nothing to answer.
 */
function readConversation(body: unknown): ChatMessage[] {
  const parsed = conversationSchema.safeParse(body);
  if (!parsed.success) {
    throw aiErrors.invalidRequest(parsed.error.issues[0]?.message ?? 'Invalid conversation.');
  }

  const messages = parsed.data.messages;
  const totalImages = messages.reduce((sum, m) => sum + (m.images?.length ?? 0), 0);
  if (totalImages > MAX_IMAGES_TOTAL) {
    throw aiErrors.invalidRequest(
      `This chat has too many images (max ${MAX_IMAGES_TOTAL}). Start a new chat to attach more.`
    );
  }

  return messages.map((message) => {
    const images = message.role === 'user' ? message.images : undefined;
    if (!message.content.trim() && (!images || images.length === 0)) {
      throw aiErrors.invalidRequest('Messages cannot be empty.');
    }
    return { role: message.role, content: message.content, ...(images?.length ? { images } : {}) };
  });
}

/**
 * Prisma hands the two lists back as raw JSON. Nothing but this app writes
 * them, so the only shape they are ever in is the one they went in as.
 */
function toEntries<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Tells the frontend whether to offer the assistant at all. Auth-only on
 * purpose — a user without access still needs to be told why it is missing.
 */
export async function getAiStatus(req: Request, res: Response): Promise<void> {
  const userId = (req as AuthenticatedRequest).userId;
  const configured = isAiConfigured();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { aiEnabled: true, aiLanguage: true },
  });
  const enabled = configured && !!user?.aiEnabled;
  res.json({
    configured,
    enabled,
    // The chat's model, shown in its header.
    model: enabled ? await resolveModel('chat') : null,
    // Sent whatever the access flag says: the preference is the user's to set
    // before an admin ever turns the assistant on for them.
    language: user?.aiLanguage || DEFAULT_AI_LANGUAGE,
  });
}

/** The dropdown's options — one list, so what is offered is what is accepted. */
export function getAiLanguages(_req: Request, res: Response): void {
  res.json(AI_LANGUAGES);
}

/**
 * Sets the language the assistant works in. Auth-only, like the status it shows
 * up in: picking it is a preference, not a use of the assistant.
 */
export async function patchAiLanguage(req: Request, res: Response): Promise<void> {
  const userId = (req as AuthenticatedRequest).userId;
  const parsed = aiLanguageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid language.' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { aiLanguage: parsed.data.language },
    select: { aiLanguage: true },
  });
  res.json({ language: updated.aiLanguage });
}

export async function postAiChat(req: Request, res: Response): Promise<void> {
  try {
    const messages = readConversation(req.body);
    if (messages[messages.length - 1].role !== 'user') {
      throw aiErrors.invalidRequest('The last message must come from you.');
    }

    const { content, truncated } = await continueChat(messages, (req as AiRequest).aiLanguage);
    res.json({ message: { role: 'assistant', content }, truncated });
  } catch (err) {
    sendAiError(res, err);
  }
}

/**
 * Structured-output pass over the chat, then the exact same landing as a URL
 * capture: a real recipe row the user is dropped into the editor on. Images are
 * left to the user — the model has none to give us.
 */
export async function postAiRecipe(req: Request, res: Response): Promise<void> {
  const userId = (req as AuthenticatedRequest).userId;
  try {
    const messages = readConversation(req.body);
    if (!messages.some((m) => m.role === 'assistant')) throw aiErrors.noRecipe();

    const extracted = await extractRecipe(messages, (req as AiRequest).aiLanguage);

    const recipe = await createRecipe(userId, {
      title: extracted.title,
      isFallback: false,
      origin: 'AI_GENERATED',
      ingredients: extracted.ingredients,
      instructions: extracted.instructions,
      prepTime: extracted.prepTime,
      cookTime: extracted.cookTime,
      servings: extracted.servings,
      notes: extracted.notes,
    });

    if (extracted.tags.length > 0) {
      const tags = await findOrCreateTags(extracted.tags);
      await setRecipeTags(recipe.id, tags.map((t) => t.id));
    }

    logger.info({ userId, recipeId: recipe.id }, 'Created recipe from AI chat');
    res.status(201).json({ recipeId: recipe.id });
  } catch (err) {
    sendAiError(res, err);
  }
}

/**
 * The AI alternative to the site parsers: fetch the page, hand its readable
 * text to the model, and land on a real recipe the same way a URL capture
 * does. The parsers still run — they are better at finding the pictures than
 * the model, which never sees them.
 *
 * With `recipeId`, the result replaces that recipe (used when a capture came
 * back without ingredients or steps) instead of leaving a duplicate behind, and
 * `instructions` carries whatever the user asked for on top ("in German").
 */
export async function postAiCapture(req: Request, res: Response): Promise<void> {
  const userId = (req as AuthenticatedRequest).userId;
  try {
    const body = aiCaptureSchema.safeParse(req.body);
    if (!body.success) throw aiErrors.invalidRequest(body.error.issues[0]?.message ?? 'Invalid request.');
    const { url, recipeId, instructions } = body.data;

    // Ownership is settled before a single token is spent, and a recipe that
    // is not the caller's is reported the same way as one that never existed.
    const target = recipeId ? await getRecipeById(recipeId) : null;
    if (recipeId && (!target || target.ownerId !== userId)) {
      throw aiErrors.invalidRequest('That recipe is not available to parse again.');
    }

    let page;
    try {
      page = await fetchPage(url);
    } catch (err) {
      // The URL parser and the SSRF guard both name what is wrong, and the URL
      // came from this user, so the reason is safe to pass back.
      throw aiErrors.invalidRequest((err as Error).message);
    }
    if (!page.html) throw aiErrors.pageUnreachable();

    const { title, text } = extractPageText(page.html, env.AI_PAGE_MAX_CHARS);
    if (text.length < MIN_PAGE_CHARS) throw aiErrors.pageEmpty();

    const extracted = await extractRecipeFromPage(
      { url: page.url, title, text },
      instructions,
      (req as AiRequest).aiLanguage
    );
    const parsed = await parseHtml(page.html, page.url);

    const recipeData = {
      title: extracted.title,
      sourceUrl: page.url,
      isFallback: false,
      // Whatever read this page before, the model is what wrote what is here now.
      origin: 'AI_PARSED' as const,
      ingredients: extracted.ingredients,
      instructions: extracted.instructions,
      prepTime: extracted.prepTime,
      cookTime: extracted.cookTime,
      servings: extracted.servings,
      // Explicitly null rather than absent: replacing a recipe has to clear a
      // note the failed capture left behind ("Couldn't fetch this page.").
      notes: extracted.notes ?? null,
    };

    const recipe = target
      ? await updateRecipe(target.id, recipeData)
      : await createRecipe(userId, recipeData);

    // The model's own keywords, falling back to whatever a site parser found.
    const tagNames = extracted.tags.length > 0 ? extracted.tags : (parsed.tags ?? []);
    if (tagNames.length > 0) {
      const tags = await findOrCreateTags(tagNames);
      // Tags the user already put on the recipe are theirs to keep.
      const tagIds = new Set([...(target?.tags.map((t) => t.id) ?? []), ...tags.map((t) => t.id)]);
      await setRecipeTags(recipe.id, [...tagIds]);
    }

    // A replaced recipe already has the images its capture downloaded.
    if (!target || target.images.length === 0) {
      downloadImagesInBackground(recipe.id, parsed.imageUrls);
    }

    logger.info(
      { userId, recipeId: recipe.id, replaced: !!target, textChars: text.length },
      'Created recipe from AI page parse'
    );
    res.status(target ? 200 : 201).json({ recipeId: recipe.id });
  } catch (err) {
    sendAiError(res, err);
  }
}

/**
 * Rewrites a recipe the library already holds — translated, scaled, made vegan —
 * from what is saved for it, not from the page it came from. The result replaces
 * the recipe in place, so its images, its share link and the collections it sits
 * in all stay where they are.
 */
export async function postAiRework(req: Request, res: Response): Promise<void> {
  const userId = (req as AuthenticatedRequest).userId;
  try {
    const body = aiReworkSchema.safeParse(req.body);
    if (!body.success) throw aiErrors.invalidRequest(body.error.issues[0]?.message ?? 'Invalid request.');
    const { recipeId, instructions } = body.data;

    // Settled before a token is spent, and a recipe that is not the caller's is
    // reported the same way as one that never existed.
    const recipe = await getRecipeById(recipeId);
    if (!recipe || recipe.ownerId !== userId) {
      throw aiErrors.invalidRequest('That recipe is not available to rework.');
    }

    const ingredients = toEntries<IngredientEntry>(recipe.ingredients);
    const steps = toEntries<InstructionEntry>(recipe.instructions);
    // Headings alone are not a recipe, and an empty one gives the model nothing
    // to rework — say so rather than spending a request on it.
    if (![...ingredients, ...steps].some((entry) => !isSection(entry))) {
      throw aiErrors.invalidRequest('This recipe has no ingredients or steps yet, so there is nothing to rework.');
    }

    const extracted = await reworkRecipe(
      {
        title: recipe.title,
        ingredients,
        instructions: steps,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
        servings: recipe.servings,
        notes: recipe.notes,
        tags: recipe.tags.map((t) => t.name),
      },
      instructions,
      (req as AiRequest).aiLanguage
    );

    await updateRecipe(recipe.id, {
      title: extracted.title,
      // Whatever wrote this recipe before, the model is what wrote what is here
      // now. The source link stays: the recipe is still that page's, reworked.
      origin: 'AI_GENERATED',
      ingredients: extracted.ingredients,
      instructions: extracted.instructions,
      // Explicitly null rather than absent: an instruction that drops a time or
      // a note ("forget the servings") has to be able to clear it.
      prepTime: extracted.prepTime ?? null,
      cookTime: extracted.cookTime ?? null,
      servings: extracted.servings ?? null,
      notes: extracted.notes ?? null,
    });

    // The model rewrites the tags too (a translation renames them), so they
    // replace what was there instead of piling up next to it.
    if (extracted.tags.length > 0) {
      const tags = await findOrCreateTags(extracted.tags);
      await setRecipeTags(recipe.id, tags.map((t) => t.id));
    }

    logger.info({ userId, recipeId: recipe.id }, 'Reworked recipe with AI');
    res.json({ recipeId: recipe.id });
  } catch (err) {
    sendAiError(res, err);
  }
}
