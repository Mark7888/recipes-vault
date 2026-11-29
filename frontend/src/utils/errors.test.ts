import { describe, expect, it } from 'vitest';
import { getAiFailure, getErrorMessage } from './errors';

describe('getErrorMessage', () => {
  it("uses the server's message when there is one", () => {
    expect(getErrorMessage({ response: { data: { error: 'Recipe not found' } } }, 'Failed')).toBe('Recipe not found');
  });

  it.each([new Error('Network Error'), { response: { data: {} } }, { response: { data: { error: '' } } }, null, undefined, 'boom'])(
    'falls back for %j',
    (err) => {
      expect(getErrorMessage(err, 'Failed')).toBe('Failed');
    },
  );
});

describe('getAiFailure', () => {
  it('passes a structured AI error through', () => {
    const err = { response: { status: 429, data: { error: 'Slow down.', code: 'AI_RATE_LIMITED', retryable: true, retryAfterSeconds: 20 } } };
    expect(getAiFailure(err)).toEqual({ message: 'Slow down.', code: 'AI_RATE_LIMITED', retryable: true, retryAfterSeconds: 20 });
  });

  it('treats a missing retryable flag as not retryable', () => {
    expect(getAiFailure({ response: { data: { error: 'No.', code: 'AI_FORBIDDEN' } } }).retryable).toBe(false);
  });

  it('reports a request that never got an answer as a network failure', () => {
    expect(getAiFailure(new Error('Network Error'))).toMatchObject({ code: 'NETWORK', retryable: true });
  });

  it('reports an answer without a code, like a proxy error page, as unknown', () => {
    expect(getAiFailure({ response: { status: 502, data: '<html>Bad gateway</html>' } })).toMatchObject({ code: 'UNKNOWN', retryable: true });
    expect(getAiFailure({ response: { status: 500, data: { error: 'Boom' } } })).toEqual({ message: 'Boom', code: 'UNKNOWN', retryable: true });
  });
});
