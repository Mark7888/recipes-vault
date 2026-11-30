import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));
// Which model a task resolves to is model-settings' business (and its tests');
// here it is whatever each test says, the default unless told otherwise.
vi.mock('./model-settings.service.js', () => ({
  resolveModel: vi.fn(async () => process.env.TEST_RESOLVED_MODEL ?? 'google/gemini-3.1-flash-lite'),
}));

const API_KEY = 'sk-or-test-key-123';

/**
 * env.ts reads process.env once, at import, so each configuration gets a fresh
 * copy of the modules.
 */
async function load(vars: Record<string, string | undefined> = {}) {
  const settings: Record<string, string | undefined> = {
    OPENROUTER_API_KEY: API_KEY,
    AI_APP_URL: undefined,
    AI_REASONING_EFFORT: undefined,
    ...vars,
  };
  const saved = Object.fromEntries(Object.keys(settings).map((k) => [k, process.env[k]]));
  const apply = (values: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };

  apply(settings);
  vi.resetModules();
  try {
    const axios = (await import('axios')).default;
    // The mocked axios outlives resetModules, calls from earlier loads included.
    vi.mocked(axios.post).mockReset();
    const service = await import('./openrouter.service.js');
    const { logger } = await import('../../lib/logger.js');
    const { env } = await import('../../config/env.js');
    vi.spyOn(logger, 'error').mockImplementation(() => logger);
    vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    return { post: vi.mocked(axios.post), service, logger, env };
  } finally {
    apply(saved);
  }
}

const reply = (content: unknown, extra: Record<string, unknown> = {}, choice: Record<string, unknown> = {}) => ({
  data: { model: 'some/model', choices: [{ message: { content }, finish_reason: 'stop', ...choice }], ...extra },
});

function httpError(status: number | undefined, message?: string, headers: Record<string, string> = {}, code?: string) {
  return Object.assign(new Error(message ?? 'Request failed'), {
    code,
    response: status === undefined ? undefined : { status, data: message ? { error: { message } } : {}, headers },
  });
}

const request = { task: 'chat' as const, system: 'You are a cook.', messages: [{ role: 'user' as const, content: 'Hi' }] };

afterEach(() => vi.restoreAllMocks());

describe('isAiConfigured', () => {
  it('follows whether an OpenRouter key is set', async () => {
    expect((await load()).service.isAiConfigured()).toBe(true);
    expect((await load({ OPENROUTER_API_KEY: undefined })).service.isAiConfigured()).toBe(false);
  });
});

describe('requestCompletion: the request', () => {
  it('refuses without a key, before calling out', async () => {
    const { post, service } = await load({ OPENROUTER_API_KEY: undefined });
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the system prompt first, then the conversation, with the configured model and limits', async () => {
    const { post, service, env } = await load();
    post.mockResolvedValue(reply('Hello!'));
    await service.requestCompletion({
      task: 'chat',
      system: 'You are a cook.',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
      ],
      temperature: 0.2,
    });

    const [url, body, config] = post.mock.calls[0] as [string, Record<string, unknown>, { timeout: number; headers: Record<string, string> }];
    expect(url).toBe(`${env.OPENROUTER_BASE_URL}/chat/completions`);
    expect(body).toMatchObject({
      model: env.OPENROUTER_MODEL,
      max_tokens: env.AI_MAX_OUTPUT_TOKENS,
      temperature: 0.2,
      messages: [
        { role: 'system', content: 'You are a cook.' },
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
      ],
    });
    expect(body).not.toHaveProperty('response_format');
    // The default model needs no fallback to itself.
    expect(body).not.toHaveProperty('models');
    expect(config.timeout).toBe(env.AI_TIMEOUT_MS);
    expect(config.headers).toMatchObject({ Authorization: `Bearer ${API_KEY}`, 'X-Title': env.AI_APP_NAME });
    expect(config.headers).not.toHaveProperty('HTTP-Referer');
  });

  it('sends screenshots on user turns as image parts, with default text when the turn has none', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply('ok'));
    await service.requestCompletion({
      task: 'chat',
      system: 's',
      messages: [{ role: 'user', content: '', images: ['data:image/png;base64,AAA'] }],
    });
    const body = post.mock.calls[0][1] as { messages: { content: unknown }[] };
    expect(body.messages[1].content).toEqual([
      { type: 'text', text: expect.stringMatching(/image/) },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } },
    ]);
  });

  it('sends a picked model with the default behind it as the fallback route', async () => {
    process.env.TEST_RESOLVED_MODEL = 'google/gemini-9-flash';
    try {
      const { post, service, env } = await load();
      post.mockResolvedValue(reply('ok'));
      await service.requestCompletion({ ...request, task: 'capture' });
      const { resolveModel } = await import('./model-settings.service.js');
      expect(resolveModel).toHaveBeenCalledWith('capture');
      expect(post.mock.calls[0][1]).toMatchObject({
        model: 'google/gemini-9-flash',
        models: ['google/gemini-9-flash', env.OPENROUTER_MODEL],
      });
    } finally {
      delete process.env.TEST_RESOLVED_MODEL;
    }
  });

  it('passes a structured-output format through', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply('{}'));
    await service.requestCompletion({ ...request, responseFormat: { type: 'json_schema' } });
    expect(post.mock.calls[0][1]).toMatchObject({ response_format: { type: 'json_schema' } });
  });

  it('asks for a reasoning effort only when one is configured', async () => {
    const off = await load();
    off.post.mockResolvedValue(reply('ok'));
    await off.service.requestCompletion(request);
    expect(off.post.mock.calls[0][1]).not.toHaveProperty('reasoning');

    const on = await load({ AI_REASONING_EFFORT: 'low' });
    on.post.mockResolvedValue(reply('ok'));
    await on.service.requestCompletion(request);
    expect(on.post.mock.calls[0][1]).toMatchObject({ reasoning: { effort: 'low' } });
  });

  it('identifies the app to OpenRouter when AI_APP_URL is set', async () => {
    const { post, service } = await load({ AI_APP_URL: 'https://recipes.example' });
    post.mockResolvedValue(reply('ok'));
    await service.requestCompletion(request);
    expect((post.mock.calls[0][2] as { headers: Record<string, string> }).headers['HTTP-Referer']).toBe('https://recipes.example');
  });
});

describe('requestCompletion: the reply', () => {
  it('returns the content and the token usage', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(
      reply('Hello!', { usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, completion_tokens_details: { reasoning_tokens: 2 } } }),
    );
    await expect(service.requestCompletion(request)).resolves.toEqual({
      content: 'Hello!',
      truncated: false,
      usage: { promptTokens: 10, completionTokens: 5, reasoningTokens: 2, totalTokens: 15 },
    });
  });

  it('joins a reply that comes back as content parts', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply([{ type: 'text', text: 'Hel' }, { type: 'image_url', image_url: { url: 'x' } }, { type: 'text', text: 'lo' }]));
    await expect(service.requestCompletion(request)).resolves.toMatchObject({ content: 'Hello' });
  });

  it('flags a reply cut off by the token limit', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply('Partial answ', {}, { finish_reason: 'length' }));
    await expect(service.requestCompletion(request)).resolves.toMatchObject({ content: 'Partial answ', truncated: true });
  });

  it('reads native_finish_reason when finish_reason is missing', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply('Partial', {}, { finish_reason: null, native_finish_reason: 'length' }));
    await expect(service.requestCompletion(request)).resolves.toMatchObject({ truncated: true });
  });

  it('reports a reply that ran out of tokens before saying anything as truncated', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply('', {}, { finish_reason: 'length' }));
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_TRUNCATED' });
  });

  it('reports an empty reply as a bad response', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply(null));
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_BAD_RESPONSE' });
  });

  it('reports a reply without choices as a bad response', async () => {
    const { post, service } = await load();
    post.mockResolvedValue({ data: { choices: [] } });
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_BAD_RESPONSE' });
  });

  it('reports a filtered reply as content filtered', async () => {
    const { post, service } = await load();
    post.mockResolvedValue(reply('', {}, { finish_reason: 'content_filter' }));
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_CONTENT_FILTERED' });
  });

  it('maps a provider error carried in a 200 body or in the choice', async () => {
    const top = await load();
    top.post.mockResolvedValue({ data: { error: { code: 429, message: 'slow down' } } });
    await expect(top.service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });

    const inChoice = await load();
    inChoice.post.mockResolvedValue(reply('', {}, { error: { code: 502, message: 'provider down' } }));
    await expect(inChoice.service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', status: 503 });
  });
});

describe('requestCompletion: failures', () => {
  it.each([
    [400, 'AI_BAD_RESPONSE', 500],
    [401, 'AI_NOT_CONFIGURED', 503],
    [402, 'AI_QUOTA_EXHAUSTED', 402],
    [403, 'AI_CONTENT_FILTERED', 422],
    [408, 'AI_TIMEOUT', 503],
    [413, 'AI_CONTEXT_TOO_LONG', 413],
    [429, 'AI_RATE_LIMITED', 429],
    [500, 'AI_UNAVAILABLE', 503],
    [502, 'AI_UNAVAILABLE', 503],
    [503, 'AI_UNAVAILABLE', 503],
    [504, 'AI_UNAVAILABLE', 503],
    [404, 'AI_BAD_RESPONSE', 500],
  ])('maps HTTP %i to %s, answered with %i', async (httpStatus, code, status) => {
    const { post, service } = await load();
    post.mockRejectedValue(httpError(httpStatus, 'provider message'));
    const err = await service.requestCompletion(request).catch((e: unknown) => e);
    expect(err).toMatchObject({ code, status });
    // A proxy in front of the app would swap a 502/504 body for its own page.
    expect([502, 504]).not.toContain((err as { status: number }).status);
  });

  it('recognizes a context overflow whatever the status', async () => {
    const { post, service } = await load();
    post.mockRejectedValue(httpError(400, "This model's maximum context length is 128000 tokens"));
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_CONTEXT_TOO_LONG' });
  });

  it('passes on how long the provider asked us to wait', async () => {
    const { post, service } = await load();
    post.mockRejectedValue(httpError(429, 'rate limited', { 'retry-after': '12' }));
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ retryAfterSeconds: 12 });

    post.mockRejectedValue(httpError(429, 'rate limited', { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' }));
    const err = (await service.requestCompletion(request).catch((e: unknown) => e)) as { retryAfterSeconds?: number };
    expect(err.retryAfterSeconds).toBeUndefined();
  });

  it('reports a timeout as retryable', async () => {
    const { post, service } = await load();
    post.mockRejectedValue(httpError(undefined, 'timeout of 60000ms exceeded', {}, 'ECONNABORTED'));
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_TIMEOUT', retryable: true });
  });

  it('reports an unreachable provider as unavailable, and never logs the API key', async () => {
    const { post, service, logger } = await load();
    const err = Object.assign(httpError(undefined, 'getaddrinfo ENOTFOUND', {}, 'ENOTFOUND'), {
      config: { headers: { Authorization: `Bearer ${API_KEY}` } },
    });
    post.mockRejectedValue(err);
    await expect(service.requestCompletion(request)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain(API_KEY);
  });
});
