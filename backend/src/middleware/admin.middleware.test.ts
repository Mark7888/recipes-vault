import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { signAdminToken } from '../services/admin-auth.service.js';
import { signAccessToken, signRefreshToken } from '../services/auth.service.js';
import { adminMiddleware } from './admin.middleware.js';

function run(authorization?: string) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  adminMiddleware({ headers: authorization ? { authorization } : {} } as Request, res as unknown as Response, next);
  return { status: res.status.mock.calls[0]?.[0] as number | undefined, passed: next.mock.calls.length === 1 };
}

describe('adminMiddleware', () => {
  it('lets a valid admin token through', () => {
    expect(run(`Bearer ${signAdminToken()}`)).toEqual({ status: undefined, passed: true });
  });

  it('refuses a request without a Bearer token', () => {
    expect(run()).toEqual({ status: 401, passed: false });
    expect(run('Basic abc')).toEqual({ status: 401, passed: false });
  });

  it.each([
    ['a user access token', () => signAccessToken('user-1')],
    ['a user refresh token', () => signRefreshToken('user-1')],
    ['an expired admin token', () => jwt.sign({ scope: 'admin', exp: Math.floor(Date.now() / 1000) - 5 }, env.JWT_SECRET)],
    ['an admin token signed with another secret', () => jwt.sign({ scope: 'admin' }, 'y'.repeat(40))],
    ['an API key', () => 'rv_abcdefghijklmnop'],
  ])('refuses %s', (_label, token) => {
    expect(run(`Bearer ${token()}`)).toEqual({ status: 401, passed: false });
  });
});
