import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../config/env.js';
import { signAdminToken } from './admin-auth.service.js';
import {
  hashPassword,
  passwordSchema,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyPassword,
  verifyRefreshToken,
} from './auth.service.js';

const USER = 'user-1';
const nowSeconds = () => Math.floor(Date.now() / 1000);

describe('access and refresh tokens', () => {
  it('round-trip the user id', () => {
    expect(verifyAccessToken(signAccessToken(USER)).sub).toBe(USER);
    expect(verifyRefreshToken(signRefreshToken(USER)).sub).toBe(USER);
  });

  it('cannot stand in for each other', () => {
    // A stolen refresh-cookie value must not work as a Bearer token, and an
    // access token must not mint new sessions.
    expect(() => verifyAccessToken(signRefreshToken(USER))).toThrow();
    expect(() => verifyRefreshToken(signAccessToken(USER))).toThrow();
  });

  it('are not accepted in place of an admin token, nor the other way round', () => {
    expect(() => verifyAccessToken(signAdminToken())).toThrow();
    expect(() => verifyRefreshToken(signAdminToken())).toThrow();
  });

  it('expire: access after 15 minutes, refresh after 7 days', () => {
    const access = jwt.decode(signAccessToken(USER)) as { iat: number; exp: number };
    const refresh = jwt.decode(signRefreshToken(USER)) as { iat: number; exp: number };
    expect(access.exp - access.iat).toBe(15 * 60);
    expect(refresh.exp - refresh.iat).toBe(7 * 24 * 60 * 60);
  });

  it.each([
    ['expired', jwt.sign({ sub: USER, scope: 'user', exp: nowSeconds() - 1 }, env.JWT_SECRET)],
    ['signed with another secret', jwt.sign({ sub: USER, scope: 'user' }, 'z'.repeat(40))],
    ['unsigned', jwt.sign({ sub: USER, scope: 'user' }, '', { algorithm: 'none' })],
    ['without a scope', jwt.sign({ sub: USER }, env.JWT_SECRET)],
  ])('rejects an %s access token', (_label, token) => {
    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('rejects a tampered token', () => {
    const [header, , signature] = signAccessToken(USER).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'someone-else', scope: 'user', exp: nowSeconds() + 600 })).toString('base64url');
    expect(() => verifyAccessToken(`${header}.${forged}.${signature}`)).toThrow();
  });
});

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('Correct1horse');
    expect(hash).not.toContain('Correct1horse');
    await expect(verifyPassword(hash, 'Correct1horse')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'correct1horse')).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('Same1pass')).not.toBe(await hashPassword('Same1pass'));
  });
});

describe('passwordSchema', () => {
  it.each([
    ['', 'at least 8 characters'],
    ['Ab1', 'at least 8 characters'],
    ['abcdefg1', 'uppercase'],
    ['ABCDEFGH', 'number'],
    ['Abcdefgh', 'number'],
  ])('rejects %j (%s)', (password, reason) => {
    expect(passwordSchema.validate(password)).toContain(reason);
  });

  it.each(['Abcdefg1', 'Password123', 'ÁrvíztűrŐ1tükörfúrógép'])('accepts %j', (password) => {
    expect(passwordSchema.validate(password)).toBeNull();
  });
});
