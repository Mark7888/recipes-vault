import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/prisma.js', () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock('../services/ai/openrouter.service.js', () => ({ isAiConfigured: vi.fn() }));

const { prisma } = await import('../lib/prisma.js');
const { isAiConfigured } = await import('../services/ai/openrouter.service.js');
const { aiAccessMiddleware } = await import('./ai-access.middleware.js');

const findUser = vi.mocked(prisma.user.findUnique);
const configured = vi.mocked(isAiConfigured);

function run(userId = 'user-1') {
  return new Promise<{ status?: number; body?: Record<string, unknown>; passed: boolean; nextArg?: unknown; req: Record<string, unknown> }>(
    (resolve) => {
      const req = { userId } as Record<string, unknown>;
      const out: { status?: number; body?: Record<string, unknown>; passed: boolean; nextArg?: unknown; req: typeof req } = { passed: false, req };
      const res = {
        status(code: number) {
          out.status = code;
          return this;
        },
        json(body: Record<string, unknown>) {
          out.body = body;
          resolve(out);
          return this;
        },
      };
      aiAccessMiddleware(req as unknown as Request, res as unknown as Response, (arg?: unknown) => {
        out.passed = arg === undefined;
        out.nextArg = arg;
        resolve(out);
      });
    },
  );
}

beforeEach(() => configured.mockReturnValue(true));

describe('aiAccessMiddleware', () => {
  it('answers 503 AI_NOT_CONFIGURED when the server has no OpenRouter key, without a database read', async () => {
    configured.mockReturnValue(false);
    const out = await run();
    expect(out.status).toBe(503);
    expect(out.body).toMatchObject({ code: 'AI_NOT_CONFIGURED', retryable: false });
    expect(findUser).not.toHaveBeenCalled();
  });

  it('answers 403 AI_FORBIDDEN when the user does not have the AI flag', async () => {
    findUser.mockResolvedValue({ aiEnabled: false, aiLanguage: 'en' } as never);
    const out = await run();
    expect(out.status).toBe(403);
    expect(out.body).toMatchObject({ code: 'AI_FORBIDDEN' });
    expect(out.passed).toBe(false);
  });

  it('answers 403 when the user no longer exists', async () => {
    findUser.mockResolvedValue(null);
    const out = await run();
    expect(out.status).toBe(403);
  });

  it('checks the flag of the requesting user in the database', async () => {
    findUser.mockResolvedValue({ aiEnabled: true, aiLanguage: 'de' } as never);
    await run('user-42');
    expect(findUser).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user-42' } }));
  });

  it("lets an enabled user through with their language", async () => {
    findUser.mockResolvedValue({ aiEnabled: true, aiLanguage: 'hu' } as never);
    const out = await run();
    expect(out.passed).toBe(true);
    expect(out.req.aiLanguage).toBe('hu');
  });

  it('falls back to English when the user has no language set', async () => {
    findUser.mockResolvedValue({ aiEnabled: true, aiLanguage: '' } as never);
    const out = await run();
    expect(out.passed).toBe(true);
    expect(out.req.aiLanguage).toBe('en');
  });

  it('hands a database failure to the error handler', async () => {
    findUser.mockRejectedValue(new Error('db down'));
    const out = await run();
    expect(out.nextArg).toBeInstanceOf(Error);
  });
});
