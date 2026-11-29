import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { csrfProtection } from './csrf.middleware.js';

function run(method: string, headers: Record<string, string | string[]> = {}) {
  const req = { method, headers } as unknown as Request;
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response & { status: ReturnType<typeof vi.fn> };
  const next = vi.fn() as NextFunction & ReturnType<typeof vi.fn>;
  csrfProtection(req, res, next);
  return { passed: next.mock.calls.length === 1, blocked: res.status.mock.calls[0]?.[0] === 403 };
}

const passes = (r: ReturnType<typeof run>) => expect(r).toEqual({ passed: true, blocked: false });
const blocks = (r: ReturnType<typeof run>) => expect(r).toEqual({ passed: false, blocked: true });

describe('csrfProtection', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('lets the safe method %s through even from another site', (method) => {
    passes(run(method, { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example', host: 'recipes.example' }));
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('lets a %s with a Bearer token through', (method) => {
    // A cross-site page cannot attach the header, so it is not a CSRF vector.
    passes(run(method, { authorization: 'Bearer abc', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }));
  });

  it('does not treat other Authorization schemes as a Bearer token', () => {
    blocks(run('POST', { authorization: 'Basic Zm9vOmJhcg==', 'sec-fetch-site': 'cross-site' }));
  });

  describe('Sec-Fetch-Site', () => {
    it.each(['same-origin', 'none'])('allows %s', (site) => {
      passes(run('POST', { 'sec-fetch-site': site }));
    });

    it.each(['cross-site', 'same-site'])('blocks %s', (site) => {
      blocks(run('POST', { 'sec-fetch-site': site }));
    });

    it('wins over a matching Origin', () => {
      blocks(run('POST', { 'sec-fetch-site': 'cross-site', origin: 'https://recipes.example', host: 'recipes.example' }));
    });
  });

  describe('Origin, when Sec-Fetch-Site is absent', () => {
    it('allows an Origin that matches Host', () => {
      passes(run('POST', { origin: 'https://recipes.example', host: 'recipes.example' }));
    });

    it('compares the port as part of the host', () => {
      passes(run('POST', { origin: 'http://localhost:5173', host: 'localhost:5173' }));
      blocks(run('POST', { origin: 'http://localhost:5173', host: 'localhost:3000' }));
    });

    it('blocks an Origin from another host', () => {
      blocks(run('POST', { origin: 'https://evil.example', host: 'recipes.example' }));
    });

    it('blocks a lookalike host that only shares a suffix or prefix', () => {
      blocks(run('POST', { origin: 'https://recipes.example.evil.example', host: 'recipes.example' }));
      blocks(run('POST', { origin: 'https://evilrecipes.example', host: 'recipes.example' }));
    });

    it.each(['null', 'garbage'])('blocks the unusable Origin %j', (origin) => {
      // Browsers send "null" from sandboxed frames and some redirects.
      blocks(run('POST', { origin, host: 'recipes.example' }));
    });

    it('blocks when there is no Host to compare against', () => {
      blocks(run('POST', { origin: 'https://recipes.example' }));
    });

    it('prefers X-Forwarded-Host, and only its first value, behind a proxy', () => {
      passes(run('POST', { origin: 'https://recipes.example', host: 'backend:3000', 'x-forwarded-host': 'recipes.example' }));
      passes(run('POST', {
        origin: 'https://recipes.example',
        host: 'backend:3000',
        'x-forwarded-host': 'recipes.example, proxy.internal',
      }));
      blocks(run('POST', {
        origin: 'https://recipes.example',
        host: 'recipes.example',
        'x-forwarded-host': 'proxy.internal, recipes.example',
      }));
    });
  });

  it('lets a request with neither header through: non-browser clients are not CSRF vectors', () => {
    passes(run('POST', { host: 'recipes.example' }));
  });
});
