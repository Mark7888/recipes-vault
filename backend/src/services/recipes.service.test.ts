import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => ({ prisma: { recipe: { findUnique: vi.fn() } } }));

const { prisma } = await import('../lib/prisma.js');
const { extractSiteDomain, isRecipeAccessibleByUser } = await import('./recipes.service.js');

const findRecipe = vi.mocked(prisma.recipe.findUnique);

/** A recipe as the access query loads it, already filtered to `userId`'s memberships. */
function stored({ ownerId = 'owner', onOwnersBook = false, inSharedCollection = false } = {}) {
  return {
    id: 'r1',
    ownerId,
    owner: { defaultCollection: { members: onOwnersBook ? [{ id: 'm' }] : [] } },
    collections: [
      { collection: { members: [] } },
      { collection: { members: inSharedCollection ? [{ id: 'm2' }] : [] } },
    ],
  };
}

describe('isRecipeAccessibleByUser', () => {
  it('lets the owner in', async () => {
    findRecipe.mockResolvedValue(stored({ ownerId: 'u1' }) as never);
    await expect(isRecipeAccessibleByUser('r1', 'u1')).resolves.toBe(true);
  });

  it("lets in someone the owner's recipe book is shared with", async () => {
    findRecipe.mockResolvedValue(stored({ onOwnersBook: true }) as never);
    await expect(isRecipeAccessibleByUser('r1', 'u1')).resolves.toBe(true);
  });

  it('lets in a member of a collection the recipe is in', async () => {
    findRecipe.mockResolvedValue(stored({ inSharedCollection: true }) as never);
    await expect(isRecipeAccessibleByUser('r1', 'u1')).resolves.toBe(true);
  });

  it('keeps everyone else out', async () => {
    findRecipe.mockResolvedValue(stored() as never);
    await expect(isRecipeAccessibleByUser('r1', 'u1')).resolves.toBe(false);
  });

  it('keeps out a user whose owner has no recipe book yet', async () => {
    findRecipe.mockResolvedValue({ ...stored(), owner: { defaultCollection: null } } as never);
    await expect(isRecipeAccessibleByUser('r1', 'u1')).resolves.toBe(false);
  });

  it('answers false for a recipe that does not exist', async () => {
    findRecipe.mockResolvedValue(null);
    await expect(isRecipeAccessibleByUser('missing', 'u1')).resolves.toBe(false);
  });

  it("asks only about the caller's own memberships", async () => {
    findRecipe.mockResolvedValue(null);
    await isRecipeAccessibleByUser('r1', 'u1');
    expect(JSON.stringify(findRecipe.mock.calls[0][0])).toContain('"userId":"u1"');
  });
});

describe('extractSiteDomain', () => {
  it.each([
    ['https://www.nosalty.hu/recept/x', 'nosalty.hu'],
    ['http://cookpad.com/hu/receptek/1', 'cookpad.com'],
    ['https://m.example.co.uk/a?b=c', 'm.example.co.uk'],
    ['https://WWW.Example.com/', 'example.com'],
  ])('reads %s as %s', (url, domain) => {
    expect(extractSiteDomain(url)).toBe(domain);
  });

  it.each([null, undefined, '', 'not a url'])('has no domain for %j', (url) => {
    expect(extractSiteDomain(url)).toBeNull();
  });
});
