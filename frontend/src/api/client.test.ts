// @vitest-environment jsdom
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../store/authStore';
import { apiClient } from './client';

/** Answers every request through apiClient: 401 unless `ok` says otherwise. */
const adapter = vi.fn<(config: InternalAxiosRequestConfig) => Promise<AxiosResponse>>();

function answer(config: InternalAxiosRequestConfig, status: number, data: unknown = {}): Promise<AxiosResponse> {
  const response = { status, data, headers: {}, statusText: '', config } as AxiosResponse;
  if (status < 400) return Promise.resolve(response);
  return Promise.reject(new AxiosError(`Request failed with status code ${status}`, undefined, config, null, response));
}

/** The server: accepts only `validToken`, answers 401 otherwise. */
function server(validToken: string) {
  adapter.mockImplementation((config) =>
    config.headers.Authorization === `Bearer ${validToken}` ? answer(config, 200, { ok: true, url: config.url }) : answer(config, 401),
  );
}

const refresh = vi.spyOn(axios, 'post');

beforeEach(() => {
  apiClient.defaults.adapter = adapter;
  useAuthStore.setState({ user: { id: 'u1', username: 'alice' }, accessToken: 'expired' });
  window.history.replaceState(null, '', '/recipes');
});
afterEach(() => {
  adapter.mockReset();
  refresh.mockReset();
});

describe('apiClient', () => {
  it('sends the access token as a Bearer header', async () => {
    useAuthStore.setState({ accessToken: 'good' });
    server('good');
    await apiClient.get('/recipes');
    expect(adapter.mock.calls[0][0].headers.Authorization).toBe('Bearer good');
  });

  it('sends no Authorization header when signed out', async () => {
    useAuthStore.setState({ accessToken: null });
    adapter.mockImplementation((config) => answer(config, 200));
    await apiClient.get('/shared/x');
    expect(adapter.mock.calls[0][0].headers.Authorization).toBeUndefined();
  });

  it('refreshes an expired token once and retries the request with the new one', async () => {
    server('fresh');
    refresh.mockResolvedValue({ data: { accessToken: 'fresh' } });

    const res = await apiClient.get('/recipes');
    expect(res.data).toMatchObject({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith('/api/auth/refresh', {}, { withCredentials: true });
    expect(useAuthStore.getState().accessToken).toBe('fresh');
  });

  it('does not loop when the request still fails after a refresh', async () => {
    server('never');
    refresh.mockResolvedValue({ data: { accessToken: 'fresh-but-useless' } });
    await expect(apiClient.get('/recipes')).rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it('shares one refresh between requests that fail at the same time', async () => {
    server('fresh');
    let release!: (value: unknown) => void;
    refresh.mockReturnValue(new Promise((resolve) => (release = resolve)) as never);

    const requests = Promise.all([apiClient.get('/recipes'), apiClient.get('/collections'), apiClient.get('/tags')]);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    release({ data: { accessToken: 'fresh' } });

    const results = await requests;
    expect(results.map((r) => r.data.url)).toEqual(['/recipes', '/collections', '/tags']);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves 401s from the auth endpoints alone, such as a wrong password', async () => {
    adapter.mockImplementation((config) => answer(config, 401, { error: 'Invalid credentials' }));
    await expect(apiClient.post('/auth/login', {})).rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).not.toBeNull();
  });

  it('passes other errors straight through', async () => {
    adapter.mockImplementation((config) => answer(config, 500));
    await expect(apiClient.get('/recipes')).rejects.toMatchObject({ response: { status: 500 } });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('signs out and goes to the login page when the session cannot be refreshed', async () => {
    server('fresh');
    refresh.mockRejectedValue(new Error('refresh token expired'));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, set href(value: string) { assign(value); } });
    try {
      await expect(apiClient.get('/recipes')).rejects.toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(useAuthStore.getState()).toMatchObject({ user: null, accessToken: null });
    expect(assign).toHaveBeenCalledWith('/login');
  });
});
