import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { LinkPreview } from './services/link-preview.service.js';

vi.mock('./lib/prisma.js', () => ({ prisma: {} }));
vi.mock('./middleware/request-logger.middleware.js', () => ({
  requestLogger: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('./services/recipes.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./services/recipes.service.js')>()),
  getRecipeByShareToken: vi.fn(),
}));
// The built SPA shell does not exist in a test run; answer with the preview
// itself, which is the only thing these routes decide.
vi.mock('./services/link-preview.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./services/link-preview.service.js')>()),
  sendAppHtml: vi.fn(async (res: Response, _dir: string, preview: LinkPreview) => {
    res.json(preview);
  }),
}));

const { getRecipeByShareToken } = await import('./services/recipes.service.js');
const { createApp, parseTrustProxy } = await import('./app.js');

const findShared = vi.mocked(getRecipeByShareToken);
let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

async function previewOf(path: string): Promise<LinkPreview> {
  const res = await fetch(base + path, { headers: { 'x-forwarded-host': 'recipes.example', 'x-forwarded-proto': 'https' } });
  expect(res.status).toBe(200);
  return (await res.json()) as LinkPreview;
}

const sharedRecipe = {
  title: 'Lecsó',
  notes: 'A summer classic.',
  ingredients: [{ amount: '1', unit: 'kg', name: 'peppers' }],
  instructions: [{ step: 1, text: 'Cook.' }],
  prepTime: 10,
  cookTime: 30,
  servings: 4,
  coverImageId: null,
  images: [],
};

describe('GET /shared/:token link previews', () => {
  it('previews a shared recipe as an article that search engines must not index', async () => {
    findShared.mockResolvedValue(sharedRecipe as never);
    const preview = await previewOf('/shared/real-token');
    expect(findShared).toHaveBeenCalledWith('real-token');
    expect(preview).toMatchObject({
      title: 'Lecsó',
      description: 'A summer classic.',
      type: 'article',
      noindex: true,
      url: 'https://recipes.example/shared/real-token',
    });
  });

  it('previews an unknown token exactly like any other page of the app', async () => {
    // Anything that differs would let a crawler (or anyone pasting links into
    // a messenger) tell which share tokens exist.
    findShared.mockResolvedValue(null);
    const unknown = await previewOf('/shared/made-up-token');
    const generic = await previewOf('/recipes');

    expect(unknown.url).toBe('https://recipes.example/shared/made-up-token');
    expect(generic.url).toBe('https://recipes.example/recipes');
    expect({ ...unknown, url: undefined }).toEqual({ ...generic, url: undefined });
    expect(unknown.noindex).toBeUndefined();
  });
});

describe('parseTrustProxy', () => {
  it.each([
    [undefined, undefined],
    ['', undefined],
    ['  ', undefined],
    ['true', true],
    ['false', false],
    ['1', 1],
    [' 2 ', 2],
    ['loopback', 'loopback'],
    ['10.0.0.0/8, 172.16.0.0/12', '10.0.0.0/8, 172.16.0.0/12'],
  ])('reads %j as %j', (raw, expected) => {
    expect(parseTrustProxy(raw)).toBe(expected);
  });
});
