import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Real randomness unless a test fixes it, so a minted token can be compared
// against a digest worked out in advance instead of being hashed here.
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return { ...actual, randomBytes: vi.fn(actual.randomBytes) };
});
vi.mock('../lib/prisma.js', () => ({
  prisma: { apiKey: { findUnique: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() } },
}));

const { randomBytes } = await import('node:crypto');
const { prisma } = await import('../lib/prisma.js');
const keys = await import('./api-keys.service.js');

const db = vi.mocked(prisma.apiKey);
const TOKEN = 'rv_' + 'a'.repeat(43);
/** SHA-256 of TOKEN, worked out once rather than hashed again in the test. */
const TOKEN_DIGEST = 'e231a942cc763790ee1f675ac5249d8899e8aac0a018fca71e8eeee73859f220';

function storedKey(overrides: Record<string, unknown> = {}) {
  return {
    id: 'key-1',
    userId: 'user-1',
    name: 'CI',
    keyHash: TOKEN_DIGEST,
    prefix: TOKEN.slice(0, 11),
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    user: { status: 'ACTIVE' },
    ...overrides,
  };
}

beforeEach(() => {
  db.update.mockResolvedValue({} as never);
});

describe('looksLikeApiKey', () => {
  it('recognizes the rv_ prefix only', () => {
    expect(keys.looksLikeApiKey(TOKEN)).toBe(true);
    expect(keys.looksLikeApiKey('eyJhbGciOiJIUzI1NiJ9.e30.x')).toBe(false);
    expect(keys.looksLikeApiKey('RV_abc')).toBe(false);
    expect(keys.looksLikeApiKey('')).toBe(false);
  });
});

describe('isExpired', () => {
  const now = new Date('2026-06-01T12:00:00Z');

  it('never expires a key without an expiry date', () => {
    expect(keys.isExpired({ expiresAt: null }, now)).toBe(false);
  });

  it('expires a key at its expiry instant, not a moment later', () => {
    expect(keys.isExpired({ expiresAt: new Date(now.getTime() + 1) }, now)).toBe(false);
    expect(keys.isExpired({ expiresAt: now }, now)).toBe(true);
    expect(keys.isExpired({ expiresAt: new Date(now.getTime() - 1) }, now)).toBe(true);
  });
});

describe('createApiKey', () => {
  it('returns a fresh rv_ token once and stores only its SHA-256 digest', async () => {
    db.count.mockResolvedValue(0);
    db.create.mockImplementation((async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'new', createdAt: new Date(), lastUsedAt: null, revokedAt: null, ...data,
    })) as never);

    vi.mocked(randomBytes).mockImplementationOnce(((size: number) => Buffer.alloc(size, 7)) as never);

    const { token, key } = await keys.createApiKey('user-1', { name: 'Laptop', expiresAt: null });

    expect(token).toBe('rv_BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc');
    const data = db.create.mock.calls[0][0].data as Record<string, unknown>;
    // SHA-256 of that token, worked out once.
    expect(data.keyHash).toBe('f8c4ab6e9fb58b0943e3fc65353064db5232bd7372faf0b41bd09b351cec8480');
    expect(JSON.stringify(data)).not.toContain(token);
    expect(token.startsWith(data.prefix as string)).toBe(true);
    expect(key).toMatchObject({ name: 'Laptop', active: true, expired: false });
    expect(key).not.toHaveProperty('keyHash');
  });

  it('mints a different token every time', async () => {
    db.count.mockResolvedValue(0);
    db.create.mockImplementation((async ({ data }: { data: Record<string, unknown> }) => ({ id: 'x', createdAt: new Date(), ...data })) as never);
    const a = await keys.createApiKey('user-1', { name: 'a', expiresAt: null });
    const b = await keys.createApiKey('user-1', { name: 'b', expiresAt: null });
    expect(a.token).not.toBe(b.token);
  });

  it(`refuses a key past ${keys.MAX_KEYS_PER_USER} live ones`, async () => {
    db.count.mockResolvedValue(keys.MAX_KEYS_PER_USER);
    await expect(keys.createApiKey('user-1', { name: 'one too many', expiresAt: null })).rejects.toBeInstanceOf(
      keys.ApiKeyLimitError,
    );
    expect(db.create).not.toHaveBeenCalled();
  });

  it('counts only live keys of that user against the cap', async () => {
    db.count.mockResolvedValue(keys.MAX_KEYS_PER_USER - 1);
    db.create.mockImplementation((async ({ data }: { data: Record<string, unknown> }) => ({ id: 'x', createdAt: new Date(), ...data })) as never);
    await keys.createApiKey('user-1', { name: 'last one', expiresAt: null });
    expect(db.count.mock.calls[0][0]?.where).toMatchObject({ userId: 'user-1', revokedAt: null });
  });
});

describe('authenticateApiKey', () => {
  afterEach(() => vi.useRealTimers());

  it('looks the key up by its digest, never by the token itself', async () => {
    db.findUnique.mockResolvedValue(null);
    await keys.authenticateApiKey(TOKEN);
    expect(db.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { keyHash: TOKEN_DIGEST } }));
    expect(JSON.stringify(db.findUnique.mock.calls[0])).not.toContain(TOKEN);
  });

  it('accepts a live key of an active user', async () => {
    db.findUnique.mockResolvedValue(storedKey() as never);
    await expect(keys.authenticateApiKey(TOKEN)).resolves.toEqual({ ok: true, userId: 'user-1', apiKeyId: 'key-1', name: 'CI' });
  });

  it('rejects an unknown key', async () => {
    db.findUnique.mockResolvedValue(null);
    await expect(keys.authenticateApiKey(TOKEN)).resolves.toEqual({ ok: false, reason: 'unknown' });
  });

  it('rejects a revoked key, even an unexpired one', async () => {
    db.findUnique.mockResolvedValue(storedKey({ revokedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) }) as never);
    await expect(keys.authenticateApiKey(TOKEN)).resolves.toEqual({ ok: false, reason: 'revoked' });
  });

  it('rejects an expired key', async () => {
    db.findUnique.mockResolvedValue(storedKey({ expiresAt: new Date(Date.now() - 1000) }) as never);
    await expect(keys.authenticateApiKey(TOKEN)).resolves.toEqual({ ok: false, reason: 'expired' });
  });

  it.each(['PENDING_DELETION', 'DELETED'])('rejects the key of a %s user', async (status) => {
    db.findUnique.mockResolvedValue(storedKey({ user: { status } }) as never);
    await expect(keys.authenticateApiKey(TOKEN)).resolves.toEqual({ ok: false, reason: 'inactive-user' });
  });

  it('records the use at most once a minute', async () => {
    db.findUnique.mockResolvedValue(storedKey({ lastUsedAt: new Date(Date.now() - 10_000) }) as never);
    await keys.authenticateApiKey(TOKEN);
    expect(db.update).not.toHaveBeenCalled();

    db.findUnique.mockResolvedValue(storedKey({ lastUsedAt: new Date(Date.now() - 120_000) }) as never);
    await keys.authenticateApiKey(TOKEN);
    expect(db.update).toHaveBeenCalledTimes(1);
  });

  it('does not fail the request when recording the use fails', async () => {
    db.findUnique.mockResolvedValue(storedKey() as never);
    db.update.mockRejectedValue(new Error('db down'));
    await expect(keys.authenticateApiKey(TOKEN)).resolves.toMatchObject({ ok: true });
  });

  it('does not record a use for a rejected key', async () => {
    db.findUnique.mockResolvedValue(storedKey({ revokedAt: new Date() }) as never);
    await keys.authenticateApiKey(TOKEN);
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe('revokeApiKey', () => {
  it("scopes the revocation to the caller's own keys", async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    await expect(keys.revokeApiKey('user-1', 'key-1')).resolves.toBe(true);
    expect(db.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'key-1', userId: 'user-1' });
  });

  it("reports another user's key as not found", async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    db.findFirst.mockResolvedValue(null);
    await expect(keys.revokeApiKey('user-2', 'key-1')).resolves.toBe(false);
    expect(db.findFirst.mock.calls[0][0]?.where).toMatchObject({ id: 'key-1', userId: 'user-2' });
  });

  it('treats revoking an already revoked key as success', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    db.findFirst.mockResolvedValue({ id: 'key-1' } as never);
    await expect(keys.revokeApiKey('user-1', 'key-1')).resolves.toBe(true);
  });
});

describe('toApiKeySummary', () => {
  it('never exposes the hash and marks revoked or expired keys inactive', () => {
    const live = keys.toApiKeySummary(storedKey() as never);
    expect(live).not.toHaveProperty('keyHash');
    expect(live).toMatchObject({ active: true, expired: false, revokedAt: null });

    expect(keys.toApiKeySummary(storedKey({ revokedAt: new Date() }) as never)).toMatchObject({ active: false });
    expect(keys.toApiKeySummary(storedKey({ expiresAt: new Date(Date.now() - 1) }) as never)).toMatchObject({
      active: false,
      expired: true,
    });
  });
});
