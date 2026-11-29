import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock('../services/api-keys.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/api-keys.service.js')>()),
  authenticateApiKey: vi.fn(),
}));

const { prisma } = await import('../lib/prisma.js');
const { authenticateApiKey } = await import('../services/api-keys.service.js');
const { signAccessToken, signRefreshToken } = await import('../services/auth.service.js');
const { signAdminToken } = await import('../services/admin-auth.service.js');
const { authMiddleware, requireSession } = await import('./auth.middleware.js');
const { env } = await import('../config/env.js');

const findUser = vi.mocked(prisma.user.findUnique);
const authKey = vi.mocked(authenticateApiKey);

interface Outcome {
  status?: number;
  body?: { error: string };
  wwwAuthenticate?: string;
  req: Request & { userId?: string; auth?: unknown };
  nextArg?: unknown;
  nextCalled: boolean;
}

/** Runs the middleware to completion, whichever way it ends. */
function run(headers: Record<string, string>): Promise<Outcome> {
  return new Promise((resolve) => {
    const req = { headers } as unknown as Outcome['req'];
    const out: Outcome = { req, nextCalled: false };
    const res = {
      setHeader: (name: string, value: string) => {
        if (name.toLowerCase() === 'www-authenticate') out.wwwAuthenticate = value;
      },
      status(code: number) {
        out.status = code;
        return this;
      },
      json(body: { error: string }) {
        out.body = body;
        resolve(out);
        return this;
      },
    } as unknown as Response;
    const next: NextFunction = (arg?: unknown) => {
      out.nextCalled = true;
      out.nextArg = arg;
      resolve(out);
    };
    authMiddleware(req, res, next);
  });
}

const USER_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  findUser.mockResolvedValue({ status: 'ACTIVE' } as never);
});

describe('authMiddleware: missing credentials', () => {
  it.each([
    [{}],
    [{ authorization: 'Bearer ' }],
    [{ authorization: 'Bearer    ' }],
    [{ authorization: 'Basic Zm9vOmJhcg==' }],
    [{ authorization: 'bearer lowercase-scheme-token' }],
    [{ 'x-api-key': '   ' }],
  ])('answers 401 with a WWW-Authenticate challenge for %j', async (headers) => {
    const out = await run(headers);
    expect(out.status).toBe(401);
    expect(out.body?.error).toBe('Missing authorization header');
    expect(out.wwwAuthenticate).toMatch(/^Bearer /);
    expect(out.nextCalled).toBe(false);
  });
});

describe('authMiddleware: session tokens', () => {
  it('accepts a valid access token for an active user', async () => {
    const out = await run({ authorization: `Bearer ${signAccessToken(USER_ID)}` });
    expect(out.nextCalled).toBe(true);
    expect(out.nextArg).toBeUndefined();
    expect(out.req.userId).toBe(USER_ID);
    expect(out.req.auth).toEqual({ userId: USER_ID, kind: 'session' });
    expect(findUser).toHaveBeenCalledWith(expect.objectContaining({ where: { id: USER_ID } }));
  });

  it('rejects a user who was deleted after the token was issued', async () => {
    findUser.mockResolvedValue(null);
    const out = await run({ authorization: `Bearer ${signAccessToken(USER_ID)}` });
    expect(out.status).toBe(401);
    expect(out.body?.error).toBe('Account is no longer active');
  });

  it('rejects a user who is pending deletion', async () => {
    findUser.mockResolvedValue({ status: 'PENDING_DELETION' } as never);
    const out = await run({ authorization: `Bearer ${signAccessToken(USER_ID)}` });
    expect(out.status).toBe(401);
    expect(out.req.userId).toBeUndefined();
  });

  it.each([
    ['a refresh token', () => signRefreshToken(USER_ID)],
    ['an admin token', () => signAdminToken()],
    ['a token signed with another secret', () => jwt.sign({ sub: USER_ID, scope: 'user' }, 'x'.repeat(40))],
    ['an expired token', () => jwt.sign({ sub: USER_ID, scope: 'user', exp: Math.floor(Date.now() / 1000) - 10 }, env.JWT_SECRET)],
    ['an unsigned token', () => jwt.sign({ sub: USER_ID, scope: 'user' }, '', { algorithm: 'none' })],
    ['garbage', () => 'not.a.jwt'],
  ])('rejects %s without touching the database', async (_label, makeToken) => {
    const out = await run({ authorization: `Bearer ${makeToken()}` });
    expect(out.status).toBe(401);
    expect(out.body?.error).toBe('Invalid or expired token');
    expect(findUser).not.toHaveBeenCalled();
  });

  it('hands a database failure to the error handler instead of hanging', async () => {
    findUser.mockRejectedValue(new Error('db down'));
    const out = await run({ authorization: `Bearer ${signAccessToken(USER_ID)}` });
    expect(out.nextArg).toBeInstanceOf(Error);
    expect(out.req.userId).toBeUndefined();
  });
});

describe('authMiddleware: API keys', () => {
  const KEY = 'rv_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';

  it('accepts a valid key from the Authorization header', async () => {
    authKey.mockResolvedValue({ ok: true, userId: USER_ID, apiKeyId: 'key-1', name: 'CI' });
    const out = await run({ authorization: `Bearer ${KEY}` });
    expect(authKey).toHaveBeenCalledWith(KEY);
    expect(out.nextCalled).toBe(true);
    expect(out.req.userId).toBe(USER_ID);
    expect(out.req.auth).toEqual({ userId: USER_ID, kind: 'api-key', apiKeyId: 'key-1', apiKeyName: 'CI' });
  });

  it('accepts a valid key from X-API-Key, trimmed', async () => {
    authKey.mockResolvedValue({ ok: true, userId: USER_ID, apiKeyId: 'key-1', name: 'CI' });
    const out = await run({ 'x-api-key': `  ${KEY}  ` });
    expect(authKey).toHaveBeenCalledWith(KEY);
    expect(out.nextCalled).toBe(true);
  });

  it('never treats an API key as a JWT, nor a JWT as an API key', async () => {
    authKey.mockResolvedValue({ ok: false, reason: 'unknown' });
    await run({ authorization: `Bearer ${KEY}` });
    expect(findUser).not.toHaveBeenCalled();

    authKey.mockClear();
    await run({ authorization: `Bearer ${signAccessToken(USER_ID)}` });
    expect(authKey).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown', 'Invalid API key'],
    ['revoked', 'This API key has been revoked'],
    ['expired', 'This API key has expired'],
    ['inactive-user', 'Account is no longer active'],
  ] as const)('answers a %s key with 401 "%s"', async (reason, message) => {
    authKey.mockResolvedValue({ ok: false, reason });
    const out = await run({ 'x-api-key': KEY });
    expect(out.status).toBe(401);
    expect(out.body?.error).toBe(message);
    expect(out.nextCalled).toBe(false);
  });
});

describe('requireSession', () => {
  function gate(auth: unknown) {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    requireSession({ auth } as unknown as Request, res as unknown as Response, next);
    return { status: res.status.mock.calls[0]?.[0], passed: next.mock.calls.length === 1 };
  }

  it('lets a browser session through', () => {
    expect(gate({ userId: USER_ID, kind: 'session' })).toEqual({ status: undefined, passed: true });
  });

  it('refuses an API key', () => {
    expect(gate({ userId: USER_ID, kind: 'api-key', apiKeyId: 'k' })).toEqual({ status: 403, passed: false });
  });

  it('refuses a request that never went through authentication', () => {
    expect(gate(undefined)).toEqual({ status: 403, passed: false });
  });
});
