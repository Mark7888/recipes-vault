import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { safeGet } from '../utils/ssrf-guard.js';

const MAX_IMAGE_DIMENSION = 1920;

export async function ensureImagesDir(): Promise<void> {
  await fs.mkdir(env.IMAGES_DIR, { recursive: true });
}

export async function saveImage(buffer: Buffer, recipeId: string, originalName: string): Promise<string> {
  const ext = path.extname(originalName).toLowerCase() || '.jpg';
  const filename = `${randomUUID()}${ext}`;
  const filePath = path.join(env.IMAGES_DIR, filename);

  await sharp(buffer)
    .resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, { fit: 'inside', withoutEnlargement: true })
    .toFile(filePath);

  return filename;
}

export async function deleteImageFile(filePath: string): Promise<void> {
  const fullPath = path.join(env.IMAGES_DIR, filePath);
  await fs.unlink(fullPath).catch(() => {});
}

export async function copyImageFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath);
  const newFilename = `${randomUUID()}${ext}`;
  await fs.copyFile(path.join(env.IMAGES_DIR, filePath), path.join(env.IMAGES_DIR, newFilename));
  return newFilename;
}

export async function saveImageRecord(recipeId: string, filePath: string, isCover: boolean = false) {
  const count = await prisma.image.count({ where: { recipeId } });
  return prisma.image.create({ data: { recipeId, filePath, isCover, order: count } });
}

export async function reorderImages(recipeId: string, imageIds: string[]) {
  const images = await prisma.image.findMany({ where: { recipeId }, select: { id: true } });
  const existingIds = new Set(images.map((i) => i.id));
  const requested = new Set(imageIds);
  // The same id twice would pass a length check while leaving another image
  // out of the new order.
  if (
    requested.size !== imageIds.length ||
    requested.size !== existingIds.size ||
    !imageIds.every((id) => existingIds.has(id))
  ) {
    throw new Error('imageIds must match the recipe\'s current image set');
  }
  await prisma.$transaction(
    imageIds.map((id, order) => prisma.image.update({ where: { id }, data: { order } }))
  );
}

export async function downloadAndSaveImage(imageUrl: string, recipeId: string): Promise<string | null> {
  try {
    // Image URLs come from the scraped page, so they get the same SSRF guard
    // as the page itself.
    const { response } = await safeGet<ArrayBuffer>(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 10000,
      maxContentLength: 8 * 1024 * 1024,
    });
    const buffer = Buffer.from(response.data);
    // Awaited here, inside the try: a download that turns out not to be an
    // image must come back as null like any other failed one, not throw.
    return await saveImage(buffer, recipeId, 'image.jpg');
  } catch {
    return null;
  }
}

const MAX_DOWNLOADED_IMAGES = 15;

/**
 * Recipes whose captured images are still being pulled in. Kept in memory: the
 * downloads themselves live in this process, so a restart ends both together.
 * A count rather than a set, because an AI re-parse can start a second batch
 * for the same recipe while the first is still running.
 */
const pendingDownloads = new Map<string, number>();

/** Whether images are still on their way into this recipe. */
export function isDownloadingImages(recipeId: string): boolean {
  return pendingDownloads.has(recipeId);
}

function finishDownload(recipeId: string): void {
  const left = (pendingDownloads.get(recipeId) ?? 1) - 1;
  if (left > 0) pendingDownloads.set(recipeId, left);
  else pendingDownloads.delete(recipeId);
}

/**
 * Pulls the images a parser found into the recipe, in the background: the
 * capture response must not wait on somebody else's CDN. The first image that
 * lands becomes the cover.
 */
export function downloadImagesInBackground(recipeId: string, imageUrls: string[]): void {
  if (imageUrls.length === 0) return;

  // Marked before the capture responds, so the editor it opens already knows
  // to wait instead of showing an empty image list.
  pendingDownloads.set(recipeId, (pendingDownloads.get(recipeId) ?? 0) + 1);

  setImmediate(() => {
    void (async () => {
      let coverSet = false;
      for (const imgUrl of imageUrls.slice(0, MAX_DOWNLOADED_IMAGES)) {
        const filename = await downloadAndSaveImage(imgUrl, recipeId);
        if (!filename) continue;
        const imageRecord = await saveImageRecord(recipeId, filename);
        if (!coverSet) {
          coverSet = true;
          await prisma.recipe.update({ where: { id: recipeId }, data: { coverImageId: imageRecord.id } });
        }
      }
    })().catch((err: unknown) => {
      // Nobody is waiting on this any more, so a failure must not take the
      // process down with it — the user can still add images by hand.
      logger.error({ err, recipeId }, 'Background image download failed');
    }).finally(() => finishDownload(recipeId));
  });
}
