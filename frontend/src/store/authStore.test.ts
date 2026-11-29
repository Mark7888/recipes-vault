// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '../lib/queryClient';
import { useAuthStore } from './authStore';

const alice = { id: 'u-alice', username: 'alice' };
const bob = { id: 'u-bob', username: 'bob' };

beforeEach(() => {
  useAuthStore.setState({ user: null, accessToken: null });
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('authStore', () => {
  it('clears the cached data of the previous account when another user signs in', () => {
    useAuthStore.getState().setAuth(alice, 'token-a');
    queryClient.setQueryData(['recipes'], ["alice's recipes"]);

    useAuthStore.getState().setAuth(bob, 'token-b');
    expect(queryClient.getQueryData(['recipes'])).toBeUndefined();
    expect(useAuthStore.getState()).toMatchObject({ user: bob, accessToken: 'token-b' });
  });

  it('keeps the cache when the same user signs in again', () => {
    useAuthStore.getState().setAuth(alice, 'token-a');
    queryClient.setQueryData(['recipes'], ['mine']);
    useAuthStore.getState().setAuth(alice, 'token-a2');
    expect(queryClient.getQueryData(['recipes'])).toEqual(['mine']);
  });

  it('swaps only the token on a refresh', () => {
    useAuthStore.getState().setAuth(alice, 'old');
    useAuthStore.getState().setToken('new');
    expect(useAuthStore.getState()).toMatchObject({ user: alice, accessToken: 'new' });
  });

  it('forgets the user, the token and the cache on logout', () => {
    useAuthStore.getState().setAuth(alice, 'token-a');
    queryClient.setQueryData(['recipes'], ['mine']);
    useAuthStore.getState().logout();
    expect(useAuthStore.getState()).toMatchObject({ user: null, accessToken: null });
    expect(queryClient.getQueryData(['recipes'])).toBeUndefined();
  });

  it('persists the user but never the access token', () => {
    useAuthStore.getState().setAuth(alice, 'secret-access-token');
    const stored = localStorage.getItem('auth-storage') ?? '';
    expect(stored).toContain('alice');
    expect(stored).not.toContain('secret-access-token');
  });
});
