import { describe, expect, it } from 'vitest';
import { AiError, aiErrors } from './ai-errors.js';

const all: AiError[] = [
  aiErrors.notConfigured(),
  aiErrors.forbidden(),
  aiErrors.rateLimited(30, 'detail'),
  aiErrors.quotaExhausted('detail'),
  aiErrors.contextTooLong('detail'),
  aiErrors.timeout('detail'),
  aiErrors.unavailable('detail'),
  aiErrors.contentFiltered('detail'),
  aiErrors.truncated(),
  aiErrors.badResponse('detail'),
  aiErrors.noRecipe(),
  aiErrors.pageUnreachable('detail'),
  aiErrors.pageEmpty(),
  aiErrors.invalidRequest('Bad input.'),
];

describe('AI errors', () => {
  it('never answer 502 or 504, which a proxy in front of the app replaces with its own page', () => {
    for (const err of all) expect([502, 504]).not.toContain(err.status);
  });

  it('are all distinct codes with a message for the user', () => {
    expect(new Set(all.map((e) => e.code)).size).toBe(all.length);
    for (const err of all) {
      expect(err).toBeInstanceOf(Error);
      expect(err.message.length).toBeGreaterThan(0);
    }
  });

  it('keep the provider detail out of the response body', () => {
    const body = aiErrors.unavailable('upstream said: key sk-or-123 is invalid').toResponseBody();
    expect(JSON.stringify(body)).not.toContain('sk-or-123');
    expect(body).toEqual({ error: expect.any(String), code: 'AI_UNAVAILABLE', retryable: true });
  });

  it('include retryAfterSeconds only when there is one', () => {
    expect(aiErrors.rateLimited(30).toResponseBody()).toMatchObject({ code: 'AI_RATE_LIMITED', retryAfterSeconds: 30 });
    expect(aiErrors.rateLimited().toResponseBody()).not.toHaveProperty('retryAfterSeconds');
  });

  it('mark only the failures a retry can fix as retryable', () => {
    expect(aiErrors.timeout().retryable).toBe(true);
    expect(aiErrors.rateLimited().retryable).toBe(true);
    expect(aiErrors.notConfigured().retryable).toBe(false);
    expect(aiErrors.forbidden().retryable).toBe(false);
    expect(aiErrors.quotaExhausted().retryable).toBe(false);
    expect(aiErrors.noRecipe().retryable).toBe(false);
  });

  it('pass a validation message through as is', () => {
    expect(aiErrors.invalidRequest('Too many images.').toResponseBody()).toEqual({
      error: 'Too many images.',
      code: 'AI_INVALID_REQUEST',
      retryable: false,
    });
  });
});
