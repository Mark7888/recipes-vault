import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request } from 'express';
import { aiErrors } from '../services/ai/ai-errors.js';
import { env } from '../config/env.js';
import type { AuthenticatedRequest } from '../types/index.js';

const tooMany = { error: 'Too many requests, please try again later.' };

/**
 * Broad per-IP ceiling for the whole API. Generous on purpose: it is there to
 * stop floods and scripted abuse, not to get in the way of normal use. Behind a
 * reverse proxy, set TRUST_PROXY so the client IP is used instead of the
 * proxy's.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: tooMany,
});

/**
 * Credential endpoints (login, register, password reset, admin login). Only
 * failed attempts count, so a user who signs in normally is never locked out,
 * while password guessing is capped at a handful of tries per window.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many failed attempts, please try again in a few minutes.' },
});

/**
 * Charges a request to the account behind it, falling back to the IP for
 * callers who have not authenticated yet. This is what lets a user's browser
 * session and all of their API keys draw on one allowance: a key buys no extra
 * throughput, which is the same rule as "a key can do exactly what its owner
 * can do, nothing more".
 */
function accountKey(req: Request): string {
  const auth = (req as AuthenticatedRequest).auth;
  if (auth?.userId) return `user:${auth.userId}`;
  // ipKeyGenerator rather than req.ip directly: it normalizes IPv6 to a /64,
  // so one client cannot walk an allocation for a fresh budget each request.
  return ipKeyGenerator(req.ip ?? '');
}

/**
 * The per-account budget, mounted after authentication on every user-facing
 * router (see `requireUser`). It sits underneath `apiRateLimiter`, which caps
 * the whole API per IP regardless of who is calling.
 */
export const accountRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.API_RATE_LIMIT_PER_MINUTE,
  keyGenerator: accountKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: tooMany,
});

/**
 * The endpoints that spend AI credits, which cost far more than an ordinary
 * request. Per account like the budget above, and answering in the shape every
 * AI endpoint already uses, so a client's existing handling of
 * `AI_RATE_LIMITED` covers requests that come in through a key too.
 */
export const aiRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.AI_RATE_LIMIT_PER_MINUTE,
  keyGenerator: accountKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res, _next, options) => {
    const retryAfterSeconds = Math.ceil(options.windowMs / 1000);
    res.status(429).json(aiErrors.rateLimited(retryAfterSeconds, 'per-account limit').toResponseBody());
  },
});
