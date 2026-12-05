// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { canGoBack, planTabNavigation, seedDeepLinkHistory, shouldSeedHistory } from './navigation';

function resetHistory(url: string, state: unknown = null) {
  window.history.replaceState(state, '', url);
}

describe('shouldSeedHistory', () => {
  it('seeds app pages other than the list', () => {
    expect(shouldSeedHistory('/recipes/abc')).toBe(true);
    expect(shouldSeedHistory('/recipes/abc/edit')).toBe(true);
    expect(shouldSeedHistory('/shopping')).toBe(true);
    expect(shouldSeedHistory('/collections/1')).toBe(true);
  });

  it('leaves the list itself and the root redirect alone', () => {
    expect(shouldSeedHistory('/recipes')).toBe(false);
    expect(shouldSeedHistory('/')).toBe(false);
  });

  it('leaves pages outside the signed-in app alone', () => {
    for (const path of ['/login', '/register', '/reset-password', '/admin', '/shared/tok', '/api-docs']) {
      expect(shouldSeedHistory(path)).toBe(false);
    }
  });

  it('does not mistake an app page that merely starts with a public name', () => {
    expect(shouldSeedHistory('/loginhelp')).toBe(true);
  });
});

describe('seedDeepLinkHistory', () => {
  afterEach(() => resetHistory('/'));

  it('puts the recipe list under a recipe opened on a fresh load', () => {
    resetHistory('/recipes/abc/edit?aiSuggest=1');
    const before = window.history.length;
    seedDeepLinkHistory();
    expect(window.location.pathname + window.location.search).toBe('/recipes/abc/edit?aiSuggest=1');
    expect(window.history.length).toBe(before + 1);
    expect(window.history.state).toMatchObject({ idx: 1, usr: null });
  });

  it('marks a tab page as reached from the list', () => {
    resetHistory('/shopping');
    seedDeepLinkHistory();
    expect(window.history.state).toMatchObject({ idx: 1, usr: { tabFromRecipes: true } });
  });

  it('does nothing on a reload, which keeps the router state', () => {
    resetHistory('/recipes/abc', { usr: null, key: 'k', idx: 3 });
    const before = window.history.length;
    seedDeepLinkHistory();
    expect(window.history.length).toBe(before);
    expect(window.history.state).toMatchObject({ idx: 3 });
  });
});

describe('canGoBack', () => {
  afterEach(() => resetHistory('/'));

  it('only goes back over the app’s own entries', () => {
    resetHistory('/recipes/a', { usr: null, key: 'k', idx: 1 });
    expect(canGoBack(1)).toBe(true);
    expect(canGoBack(2)).toBe(false);
  });

  it('treats an entry without router state as the first', () => {
    resetHistory('/recipes/a');
    expect(canGoBack(1)).toBe(false);
  });

  it('never counts zero steps as going back', () => {
    resetHistory('/recipes/a', { usr: null, key: 'k', idx: 4 });
    expect(canGoBack(0)).toBe(false);
  });
});

describe('planTabNavigation', () => {
  it('stacks a tab opened from the list and marks it', () => {
    expect(planTabNavigation('/recipes?q=soup', null, '/shopping'))
      .toEqual({ type: 'push', state: { tabFromRecipes: true } });
  });

  it('switches between other tabs without stacking, keeping the mark', () => {
    expect(planTabNavigation('/shopping', { tabFromRecipes: true }, '/settings'))
      .toEqual({ type: 'replace', state: { tabFromRecipes: true } });
  });

  it('goes back to the list a tab was opened from', () => {
    expect(planTabNavigation('/collections', { tabFromRecipes: true }, '/recipes')).toEqual({ type: 'back' });
  });

  it('opens the list fresh when it is not the entry behind', () => {
    expect(planTabNavigation('/collections', null, '/recipes')).toEqual({ type: 'push', state: undefined });
  });

  it('stacks a tab opened from a page deeper than a tab', () => {
    expect(planTabNavigation('/recipes/abc', { tabFromRecipes: true }, '/shopping'))
      .toEqual({ type: 'push', state: undefined });
  });

  it('does not stack a tap on the tab already shown', () => {
    expect(planTabNavigation('/shopping', { tabFromRecipes: true }, '/shopping'))
      .toEqual({ type: 'replace', state: { tabFromRecipes: true } });
  });

  it('clears the list filters as a new entry, so Back brings them back', () => {
    expect(planTabNavigation('/recipes?q=soup', null, '/recipes'))
      .toEqual({ type: 'push', state: undefined });
  });
});
