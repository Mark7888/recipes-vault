import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams, type To } from 'react-router-dom';
import { canGoBack, currentOverlayId, navState, planTabNavigation, type NavState } from '../utils/navigation';

/**
 * Leaves the current page by going `steps` entries back, or, when those entries
 * are not the app's (the page was opened directly), by replacing it with
 * `fallback`. An open dialog's own entry is skipped as well, so a page can
 * leave from inside its confirmation dialog. `steps` 0 always replaces.
 */
export function useGoBack() {
  const navigate = useNavigate();
  return useCallback((steps: number, fallback: To) => {
    const total = steps > 0 && currentOverlayId() ? steps + 1 : steps;
    if (canGoBack(total)) navigate(-total);
    else navigate(fallback, { replace: true });
  }, [navigate]);
}

/** Whether the entry behind this one is the page's parent (see `NavState.fromParent`). */
export function useOpenedFromParent(): boolean {
  return !!navState(useLocation().state).fromParent;
}

type Phase = 'idle' | 'pushing' | 'active';

/**
 * Gives an open dialog its own history entry, so that the phone's Back button
 * closes it instead of leaving the page under it. The entry has the same URL
 * as the page. Closing the dialog any other way takes the entry back off.
 */
export function useCloseOnBack(open: boolean, onClose: () => void, enabled = true) {
  const navigate = useNavigate();
  const location = useLocation();
  const id = useId();
  const phase = useRef<Phase>('idle');
  const latest = useRef({ location, navigate, onClose });
  useEffect(() => {
    latest.current = { location, navigate, onClose };
  });

  const onOwnEntry = navState(location.state).overlay === id;

  useEffect(() => {
    if (!enabled) return;
    const { location: loc, navigate: nav } = latest.current;
    if (open && phase.current === 'idle') {
      phase.current = 'pushing';
      nav(
        { pathname: loc.pathname, search: loc.search, hash: loc.hash },
        { state: { ...navState(loc.state), overlay: id } satisfies NavState, preventScrollReset: true },
      );
    } else if (!open && phase.current !== 'idle') {
      phase.current = 'idle';
      if (currentOverlayId() === id) nav(-1);
    }
  }, [open, enabled, id]);

  useEffect(() => {
    if (phase.current === 'pushing' && onOwnEntry) {
      phase.current = 'active';
    } else if (phase.current === 'active' && !onOwnEntry) {
      // Back (or a navigation away) took the entry off: close to match.
      phase.current = 'idle';
      latest.current.onClose();
    } else if (phase.current === 'idle' && onOwnEntry) {
      // Closed before its entry landed; take the entry back off.
      latest.current.navigate(-1);
    }
  }, [onOwnEntry]);

  // A dialog that is unmounted while open (rather than closed) still owns its
  // entry. While the push is in flight it is left alone: in development,
  // StrictMode runs this cleanup once right after mounting.
  useEffect(() => () => {
    if (phase.current === 'active' && currentOverlayId() === id) {
      phase.current = 'idle';
      latest.current.navigate(-1);
    }
  }, [id]);
}

/**
 * A tab inside a page, kept in the URL as `?param=value`. Leaving the default
 * tab adds a history entry, so Back returns to it; coming back to the default
 * by tapping goes back through that entry rather than stacking another.
 */
export function useUrlTab<T extends string>(param: string, tabs: readonly T[], defaultTab: T): [T, (next: T) => void] {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const raw = searchParams.get(param);
  const tab = (tabs as readonly string[]).includes(raw ?? '') ? (raw as T) : defaultTab;

  const select = useCallback((next: T) => {
    if (next === tab) return;
    const state = navState(location.state);
    if (next === defaultTab && state.urlTabPushed && canGoBack(1)) {
      navigate(-1);
      return;
    }
    const params = new URLSearchParams(searchParams);
    if (next === defaultTab) params.delete(param);
    else params.set(param, next);
    const search = params.toString();
    const pushing = tab === defaultTab;
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : '' },
      {
        replace: !pushing,
        state: pushing ? { ...state, urlTabPushed: true } : location.state,
        preventScrollReset: true,
      },
    );
  }, [tab, defaultTab, param, searchParams, location, navigate]);

  return [tab, select];
}

/**
 * Page state mirrored into the query string, so that it survives leaving the
 * page and coming back (and a reload). The value lives in React state as well:
 * the router applies URL changes in a transition, which would make a text
 * field bound straight to the URL drop keystrokes and jump its cursor. Writes
 * replace the entry; a navigation to a new entry (a tab tap, Back) reloads
 * the value from the URL.
 */
export function useSearchParamsState<T>(
  read: (params: URLSearchParams) => T,
  write: (value: T) => URLSearchParams,
): [T, (next: T) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [value, setValue] = useState(() => read(searchParams));
  const [seenKey, setSeenKey] = useState(location.key);

  if (seenKey !== location.key) {
    setSeenKey(location.key);
    if (navigationType !== 'REPLACE') setValue(read(searchParams));
  }

  const update = useCallback((next: T) => {
    setValue(next);
    setSearchParams(write(next), { replace: true, preventScrollReset: true, state: location.state });
  }, [write, setSearchParams, location.state]);

  return [value, update];
}

/** Navigates as a tab tap should; see `planTabNavigation`. */
export function useTabNavigate() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback((target: string) => {
    const plan = planTabNavigation(location.pathname + location.search, location.state, target);
    if (plan.type === 'back') {
      if (canGoBack(1)) navigate(-1);
      else navigate(target, { replace: true });
      return;
    }
    navigate(target, { replace: plan.type === 'replace', state: plan.state });
  }, [location, navigate]);
}
