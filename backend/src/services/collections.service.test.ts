import { Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => {
  const tx = { collectionMembership: { update: vi.fn() }, ownershipTransfer: { delete: vi.fn() } };
  return {
    prisma: {
      collection: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
      collectionMembership: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
      ownershipTransfer: { findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
      recipeCollection: { findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
      $transaction: vi.fn(),
      __tx: tx,
    },
  };
});
vi.mock('./recipes.service.js', () => ({ isRecipeAccessibleByUser: vi.fn() }));

const { prisma } = await import('../lib/prisma.js');
const { isRecipeAccessibleByUser } = await import('./recipes.service.js');
const service = await import('./collections.service.js');
const { addMemberSchema, updateMemberRoleSchema } = await import('../schemas/collections.schema.js');

const db = vi.mocked(prisma, true);
const tx = (prisma as unknown as { __tx: { collectionMembership: { update: ReturnType<typeof vi.fn> }; ownershipTransfer: { delete: ReturnType<typeof vi.fn> } } }).__tx;
const canSee = vi.mocked(isRecipeAccessibleByUser);

const COLLECTION = 'c0000000-0000-4000-8000-000000000000';
const OWNER = 'u0000000-0000-4000-8000-00000000000a';
const ALICE = 'u0000000-0000-4000-8000-00000000000b';
const BOB = 'u0000000-0000-4000-8000-00000000000c';
const RECIPE = 'r0000000-0000-4000-8000-000000000000';

function asRecipeBook(isDefault: boolean) {
  db.collection.findUnique.mockResolvedValue({ isDefault } as never);
}

function memberships(roles: Record<string, Role>) {
  db.collectionMembership.findUnique.mockImplementation((async (args: { where: { collectionId_userId: { userId: string } } }) => {
    const userId = args.where.collectionId_userId.userId;
    const role = roles[userId];
    return role ? { id: `m-${userId}`, collectionId: COLLECTION, userId, role } : null;
  }) as never);
}

beforeEach(() => {
  asRecipeBook(false);
  memberships({ [OWNER]: Role.OWNER, [ALICE]: Role.EDITOR, [BOB]: Role.VIEWER });
  db.$transaction.mockImplementation((async (fn: (t: typeof tx) => unknown) => fn(tx)) as never);
});

describe('addRecipeToCollection', () => {
  it('links a recipe the caller can already see', async () => {
    canSee.mockResolvedValue(true);
    db.recipeCollection.create.mockResolvedValue({ id: 'rc' } as never);

    await service.addRecipeToCollection(COLLECTION, RECIPE, ALICE);

    expect(canSee).toHaveBeenCalledWith(RECIPE, ALICE);
    expect(db.recipeCollection.create).toHaveBeenCalledWith({
      data: { collectionId: COLLECTION, recipeId: RECIPE, addedById: ALICE },
    });
  });

  it('refuses to add a recipe the caller cannot see', async () => {
    // Regression: the link row is itself what grants read access, so adding an
    // arbitrary recipe id used to open that recipe up to the caller.
    canSee.mockResolvedValue(false);
    await expect(service.addRecipeToCollection(COLLECTION, RECIPE, ALICE)).rejects.toThrow('Recipe not found');
    expect(db.recipeCollection.create).not.toHaveBeenCalled();
  });

  it('answers an inaccessible recipe exactly like one that does not exist', async () => {
    // isRecipeAccessibleByUser answers false for both; the message must not
    // tell them apart either, or the endpoint becomes an id oracle.
    canSee.mockResolvedValue(false);
    const inaccessible = await service.addRecipeToCollection(COLLECTION, RECIPE, ALICE).catch((e: Error) => e.message);
    const missing = await service.addRecipeToCollection(COLLECTION, 'does-not-exist', ALICE).catch((e: Error) => e.message);
    expect(inaccessible).toBe(missing);
  });

  it('refuses to add anything to a recipe book by hand', async () => {
    asRecipeBook(true);
    canSee.mockResolvedValue(true);
    await expect(service.addRecipeToCollection(COLLECTION, RECIPE, OWNER)).rejects.toThrow(/recipe book/i);
    expect(db.recipeCollection.create).not.toHaveBeenCalled();
  });
});

describe('removeRecipeFromCollection', () => {
  beforeEach(() => {
    db.recipeCollection.findUnique.mockResolvedValue({ id: 'rc', addedById: ALICE } as never);
  });

  it('lets the owner remove any recipe', async () => {
    await service.removeRecipeFromCollection(COLLECTION, RECIPE, OWNER, Role.OWNER);
    expect(db.recipeCollection.delete).toHaveBeenCalledWith({ where: { id: 'rc' } });
  });

  it('lets an editor remove a recipe they added', async () => {
    await service.removeRecipeFromCollection(COLLECTION, RECIPE, ALICE, Role.EDITOR);
    expect(db.recipeCollection.delete).toHaveBeenCalled();
  });

  it('refuses to let a non-owner remove a recipe someone else added', async () => {
    await expect(service.removeRecipeFromCollection(COLLECTION, RECIPE, BOB, Role.EDITOR)).rejects.toThrow(
      'You can only remove recipes you added',
    );
    await expect(service.removeRecipeFromCollection(COLLECTION, RECIPE, BOB, Role.VIEWER)).rejects.toThrow();
    expect(db.recipeCollection.delete).not.toHaveBeenCalled();
  });

  it('reports a recipe that is not in the collection', async () => {
    db.recipeCollection.findUnique.mockResolvedValue(null);
    await expect(service.removeRecipeFromCollection(COLLECTION, RECIPE, OWNER, Role.OWNER)).rejects.toThrow(
      'Recipe not in collection',
    );
  });

  it('refuses to take a recipe out of a recipe book by hand', async () => {
    asRecipeBook(true);
    await expect(service.removeRecipeFromCollection(COLLECTION, RECIPE, OWNER, Role.OWNER)).rejects.toThrow(/recipe book/i);
    expect(db.recipeCollection.delete).not.toHaveBeenCalled();
  });
});

describe('member management: a collection always has exactly one owner', () => {
  it('refuses to add a second OWNER', async () => {
    // Regression: addMember used to accept OWNER while updateMemberRole refused it.
    await expect(service.addMember(COLLECTION, BOB, Role.OWNER)).rejects.toThrow('ownership transfer');
    expect(db.collectionMembership.create).not.toHaveBeenCalled();
  });

  it('refuses to promote a member to OWNER', async () => {
    await expect(service.updateMemberRole(COLLECTION, ALICE, Role.OWNER)).rejects.toThrow('ownership transfer');
    expect(db.collectionMembership.update).not.toHaveBeenCalled();
  });

  it('refuses to demote the owner, which would leave the collection ownerless', async () => {
    await expect(service.updateMemberRole(COLLECTION, OWNER, Role.EDITOR)).rejects.toThrow();
    await expect(service.updateMemberRole(COLLECTION, OWNER, Role.VIEWER)).rejects.toThrow();
    expect(db.collectionMembership.update).not.toHaveBeenCalled();
  });

  it('refuses to remove the owner, which would leave the collection ownerless', async () => {
    await expect(service.removeMember(COLLECTION, OWNER)).rejects.toThrow();
    expect(db.collectionMembership.delete).not.toHaveBeenCalled();
  });

  it('adds editors and viewers', async () => {
    await service.addMember(COLLECTION, BOB, Role.EDITOR);
    expect(db.collectionMembership.create).toHaveBeenCalledWith({
      data: { collectionId: COLLECTION, userId: BOB, role: Role.EDITOR },
    });
  });

  it('changes an ordinary member between editor and viewer', async () => {
    await service.updateMemberRole(COLLECTION, ALICE, Role.VIEWER);
    expect(db.collectionMembership.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { role: Role.VIEWER } }),
    );
  });

  it('removes an ordinary member', async () => {
    await service.removeMember(COLLECTION, BOB);
    expect(db.collectionMembership.delete).toHaveBeenCalled();
  });

  it('rejects OWNER in the add-member and change-role request bodies', () => {
    expect(addMemberSchema.safeParse({ userId: '6f1d2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b', role: 'OWNER' }).success).toBe(false);
    expect(updateMemberRoleSchema.safeParse({ role: 'OWNER' }).success).toBe(false);
    expect(addMemberSchema.safeParse({ userId: '6f1d2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b', role: 'EDITOR' }).success).toBe(true);
    expect(updateMemberRoleSchema.safeParse({ role: 'VIEWER' }).success).toBe(true);
  });
});

describe('leaveCollection', () => {
  it('lets an editor or a viewer leave', async () => {
    await service.leaveCollection(COLLECTION, ALICE);
    await service.leaveCollection(COLLECTION, BOB);
    expect(db.collectionMembership.delete).toHaveBeenCalledTimes(2);
  });

  it('refuses to let the owner leave', async () => {
    await expect(service.leaveCollection(COLLECTION, OWNER)).rejects.toThrow('The Owner cannot leave a collection');
    expect(db.collectionMembership.delete).not.toHaveBeenCalled();
  });

  it('reports a caller who is not a member', async () => {
    await expect(service.leaveCollection(COLLECTION, 'stranger')).rejects.toThrow('not a member');
  });
});

describe('recipe books', () => {
  beforeEach(() => asRecipeBook(true));

  it('cannot be renamed or deleted', async () => {
    await expect(service.renameCollection(COLLECTION, 'New name')).rejects.toThrow();
    await expect(service.deleteCollection(COLLECTION)).rejects.toThrow();
    expect(db.collection.update).not.toHaveBeenCalled();
    expect(db.collection.delete).not.toHaveBeenCalled();
  });

  it('can be shared only with viewers', async () => {
    await expect(service.addMember(COLLECTION, BOB, Role.EDITOR)).rejects.toThrow('Viewers');
    await expect(service.updateMemberRole(COLLECTION, BOB, Role.EDITOR)).rejects.toThrow();
    await service.addMember(COLLECTION, BOB, Role.VIEWER);
    expect(db.collectionMembership.create).toHaveBeenCalledTimes(1);
  });

  it('cannot be handed over', async () => {
    await expect(service.initiateOwnershipTransfer(COLLECTION, OWNER, BOB)).rejects.toThrow();
    expect(db.ownershipTransfer.create).not.toHaveBeenCalled();
  });
});

describe('ownership transfer', () => {
  const pending = { collectionId: COLLECTION, fromUserId: OWNER, toUserId: ALICE };

  describe('initiate', () => {
    it('starts a transfer to a member', async () => {
      db.ownershipTransfer.findUnique.mockResolvedValue(null);
      await service.initiateOwnershipTransfer(COLLECTION, OWNER, ALICE);
      expect(db.ownershipTransfer.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { collectionId: COLLECTION, fromUserId: OWNER, toUserId: ALICE } }),
      );
    });

    it('refuses a transfer to yourself, to a non-member, or while one is pending', async () => {
      db.ownershipTransfer.findUnique.mockResolvedValue(null);
      await expect(service.initiateOwnershipTransfer(COLLECTION, OWNER, OWNER)).rejects.toThrow('yourself');
      await expect(service.initiateOwnershipTransfer(COLLECTION, OWNER, 'stranger')).rejects.toThrow('not a member');

      db.ownershipTransfer.findUnique.mockResolvedValue(pending as never);
      await expect(service.initiateOwnershipTransfer(COLLECTION, OWNER, BOB)).rejects.toThrow('already pending');
      expect(db.ownershipTransfer.create).not.toHaveBeenCalled();
    });
  });

  describe('cancel, reject and accept check who is asking', () => {
    beforeEach(() => db.ownershipTransfer.findUnique.mockResolvedValue(pending as never));

    it('only the sender can cancel', async () => {
      await expect(service.cancelOwnershipTransfer(COLLECTION, ALICE)).rejects.toThrow('Only the sender');
      await expect(service.cancelOwnershipTransfer(COLLECTION, BOB)).rejects.toThrow('Only the sender');
      expect(db.ownershipTransfer.delete).not.toHaveBeenCalled();
      await service.cancelOwnershipTransfer(COLLECTION, OWNER);
      expect(db.ownershipTransfer.delete).toHaveBeenCalledTimes(1);
    });

    it('only the recipient can reject', async () => {
      await expect(service.rejectOwnershipTransfer(COLLECTION, OWNER)).rejects.toThrow('Only the recipient');
      await expect(service.rejectOwnershipTransfer(COLLECTION, BOB)).rejects.toThrow('Only the recipient');
      expect(db.ownershipTransfer.delete).not.toHaveBeenCalled();
      await service.rejectOwnershipTransfer(COLLECTION, ALICE);
      expect(db.ownershipTransfer.delete).toHaveBeenCalledTimes(1);
    });

    it('only the recipient can accept', async () => {
      await expect(service.acceptOwnershipTransfer(COLLECTION, OWNER)).rejects.toThrow('Only the recipient');
      await expect(service.acceptOwnershipTransfer(COLLECTION, BOB)).rejects.toThrow('Only the recipient');
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it('accepting swaps the roles and leaves exactly one owner', async () => {
      await service.acceptOwnershipTransfer(COLLECTION, ALICE);

      const updates = tx.collectionMembership.update.mock.calls.map(([args]) => [
        (args as { where: { collectionId_userId: { userId: string } } }).where.collectionId_userId.userId,
        (args as { data: { role: Role } }).data.role,
      ]);
      expect(updates).toEqual(expect.arrayContaining([[OWNER, Role.EDITOR], [ALICE, Role.OWNER]]));
      expect(updates).toHaveLength(2);
      expect(tx.ownershipTransfer.delete).toHaveBeenCalledWith({ where: { collectionId: COLLECTION } });
    });
  });

  it('treats a transfer that is already resolved as done', async () => {
    db.ownershipTransfer.findUnique.mockResolvedValue(null);
    await expect(service.cancelOwnershipTransfer(COLLECTION, OWNER)).resolves.toBeUndefined();
    await expect(service.rejectOwnershipTransfer(COLLECTION, ALICE)).resolves.toBeUndefined();
    await expect(service.acceptOwnershipTransfer(COLLECTION, ALICE)).resolves.toBeUndefined();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
