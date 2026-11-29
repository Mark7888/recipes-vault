import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    image: { count: vi.fn(), create: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    recipe: { update: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock('../utils/ssrf-guard.js', () => ({ safeGet: vi.fn() }));
// sharp stands in for decoding: a buffer that says "broken" is not an image.
const toFile = vi.fn();
vi.mock('sharp', () => ({
  default: vi.fn((buffer: Buffer) => ({
    resize: () => ({
      toFile: (path: string) => {
        toFile(path);
        return buffer.toString() === 'broken' ? Promise.reject(new Error('unsupported image format')) : Promise.resolve({});
      },
    }),
  })),
}));

const { prisma } = await import('../lib/prisma.js');
const { safeGet } = await import('../utils/ssrf-guard.js');
const { logger } = await import('../lib/logger.js');
const storage = await import('./image-storage.service.js');

const db = vi.mocked(prisma, true);
const get = vi.mocked(safeGet);

/** Serves each URL's body; a URL ending in "/fail" cannot be fetched at all. */
function serve(bodies: Record<string, string>) {
  get.mockImplementation((async (url: string) => {
    if (url.endsWith('/fail')) throw new Error('ECONNRESET');
    return { url, response: { data: Buffer.from(bodies[url] ?? 'image-bytes') } };
  }) as never);
}

/** Resolves once the background batch for `recipeId` has finished. */
async function settle(recipeId: string) {
  await vi.waitFor(() => expect(storage.isDownloadingImages(recipeId)).toBe(false));
}

beforeEach(() => {
  let n = 0;
  db.image.count.mockResolvedValue(0);
  db.image.create.mockImplementation((async ({ data }: { data: { filePath: string } }) => ({ id: `img-${++n}`, ...data })) as never);
  db.recipe.update.mockResolvedValue({} as never);
  vi.spyOn(logger, 'error').mockImplementation(() => logger);
});
afterEach(() => vi.restoreAllMocks());

describe('downloadAndSaveImage', () => {
  it('fetches through the SSRF guard with a size cap and saves the image', async () => {
    serve({});
    const filename = await storage.downloadAndSaveImage('https://cdn.example/a.jpg', 'r1');
    expect(filename).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    expect(get).toHaveBeenCalledWith('https://cdn.example/a.jpg', expect.objectContaining({ responseType: 'arraybuffer', maxContentLength: expect.any(Number) }));
  });

  it('answers null for an image that cannot be fetched', async () => {
    serve({});
    await expect(storage.downloadAndSaveImage('https://cdn.example/fail', 'r1')).resolves.toBeNull();
  });

  it('answers null, rather than throwing, for a download that is not an image', async () => {
    // Regression: the failure escaped the try/catch, since the save was
    // returned without being awaited.
    serve({ 'https://cdn.example/page.html': 'broken' });
    await expect(storage.downloadAndSaveImage('https://cdn.example/page.html', 'r1')).resolves.toBeNull();
  });
});

describe('downloadImagesInBackground', () => {
  it('does nothing for an empty list', () => {
    storage.downloadImagesInBackground('r-empty', []);
    expect(storage.isDownloadingImages('r-empty')).toBe(false);
  });

  it('marks the recipe as downloading before it returns, and clears the mark when done', async () => {
    serve({});
    storage.downloadImagesInBackground('r-mark', ['https://cdn.example/1.jpg']);
    expect(storage.isDownloadingImages('r-mark')).toBe(true);
    await settle('r-mark');
    expect(db.image.create).toHaveBeenCalledTimes(1);
  });

  it('makes the first image that lands the cover', async () => {
    serve({});
    storage.downloadImagesInBackground('r-cover', ['https://cdn.example/fail', 'https://cdn.example/2.jpg', 'https://cdn.example/3.jpg']);
    await settle('r-cover');
    expect(db.image.create).toHaveBeenCalledTimes(2);
    expect(db.recipe.update).toHaveBeenCalledTimes(1);
    expect(db.recipe.update).toHaveBeenCalledWith({ where: { id: 'r-cover' }, data: { coverImageId: 'img-1' } });
  });

  it('keeps going past a download that is not an image', async () => {
    // Regression: one bad image ended the whole batch.
    serve({ 'https://cdn.example/bad.jpg': 'broken' });
    storage.downloadImagesInBackground('r-bad', ['https://cdn.example/1.jpg', 'https://cdn.example/bad.jpg', 'https://cdn.example/3.jpg']);
    await settle('r-bad');
    expect(db.image.create).toHaveBeenCalledTimes(2);
  });

  it('downloads at most 15 images', async () => {
    serve({});
    storage.downloadImagesInBackground('r-many', Array.from({ length: 20 }, (_, i) => `https://cdn.example/${i}.jpg`));
    await settle('r-many');
    expect(get).toHaveBeenCalledTimes(15);
  });

  it('stays marked until every batch for the recipe has finished', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    get.mockImplementation((async (url: string) => {
      if (url.includes('slow')) await gate;
      return { url, response: { data: Buffer.from('image-bytes') } };
    }) as never);

    storage.downloadImagesInBackground('r-two', ['https://cdn.example/slow.jpg']);
    storage.downloadImagesInBackground('r-two', ['https://cdn.example/fast.jpg']);
    await vi.waitFor(() => expect(db.image.create).toHaveBeenCalledTimes(1));
    expect(storage.isDownloadingImages('r-two')).toBe(true);

    release();
    await settle('r-two');
  });

  it('logs a failure and clears the mark instead of crashing the process', async () => {
    serve({});
    db.image.create.mockRejectedValue(new Error('db down'));
    storage.downloadImagesInBackground('r-fail', ['https://cdn.example/1.jpg']);
    await settle('r-fail');
    expect(logger.error).toHaveBeenCalled();
  });
});

describe('reorderImages', () => {
  beforeEach(() => {
    db.image.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }] as never);
    db.$transaction.mockResolvedValue([] as never);
  });

  it("writes the new order of the recipe's images", async () => {
    await storage.reorderImages('r', ['c', 'a', 'b']);
    expect(db.image.update.mock.calls.map(([args]) => [args.where.id, args.data.order])).toEqual([
      ['c', 0],
      ['a', 1],
      ['b', 2],
    ]);
  });

  it.each([
    ['a missing image', ['a', 'b']],
    ['an image of another recipe', ['a', 'b', 'x']],
    ['an extra image', ['a', 'b', 'c', 'x']],
    ['the same image twice', ['a', 'a', 'b']],
  ])('refuses a list with %s', async (_label, ids) => {
    await expect(storage.reorderImages('r', ids)).rejects.toThrow('imageIds must match');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
