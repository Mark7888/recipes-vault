/**
 * History helpers behind the phone's Back button.
 *
 * React Router keeps `{ usr, key, idx }` in `window.history.state`: `usr` is the
 * state passed to `navigate`, `idx` the entry's position counted from the
 * app's first entry in this tab. Everything here reads that shape.
 */

/** What the app itself stores in an entry's `state`, beside anything else. */
export interface NavState {
  /** The entry behind this one is this page's parent (the recipe an editor edits). */
  fromParent?: boolean;
  /** A tab page reached from the recipe list, which sits right behind it. */
  tabFromRecipes?: boolean;
  /** A tab inside a page (`?tab=…`) pushed over the page's default tab. */
  urlTabPushed?: boolean;
  /** The id of the dialog this entry was pushed for; Back closes it. */
  overlay?: string;
}

export function navState(state: unknown): NavState {
  return state && typeof state === 'object' ? (state as NavState) : {};
}

/** The pages the bottom navigation switches between. */
export const TAB_ROOTS = ['/recipes', '/collections', '/recipes/add', '/shopping', '/settings'] as const;

export function isTabRoot(pathname: string): boolean {
  return (TAB_ROOTS as readonly string[]).includes(pathname);
}

/** Position of the current entry among the app's own; 0 when unknown. */
export function historyIndex(): number {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : 0;
}

/** Whether going back `steps` entries stays inside the app. */
export function canGoBack(steps: number): boolean {
  return steps > 0 && historyIndex() >= steps;
}

/** The dialog id stored on the current browser entry, read straight from it. */
export function currentOverlayId(): string | undefined {
  const usr = (window.history.state as { usr?: unknown } | null)?.usr;
  return navState(usr).overlay;
}

// Pages that are not part of the signed-in app: nothing should sit under them.
const STANDALONE_PREFIXES = ['/login', '/register', '/reset-password', '/admin', '/shared/', '/api-docs'];

/**
 * Whether a fresh page load at `pathname` should get the recipe list put under
 * it. A recipe opened from a shared link, or the editor a share-to-app capture
 * lands on, would otherwise be the only entry, and Back would close the app.
 */
export function shouldSeedHistory(pathname: string): boolean {
  if (pathname === '/' || pathname === '/recipes') return false;
  return !STANDALONE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`));
}

function randomKey(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Runs before the router is created. A document that opens without the
 * router's state is a fresh load (a reload keeps it); when it opens on an app
 * page other than the list, the list is written under it so that Back lands
 * there. Tab pages are marked as reached from the list, as they would be by tap.
 */
export function seedDeepLinkHistory(): void {
  const { history, location } = window;
  const state = history.state as { idx?: unknown } | null;
  if (typeof state?.idx === 'number' || !shouldSeedHistory(location.pathname)) return;
  const target = location.pathname + location.search + location.hash;
  const usr: NavState | null = isTabRoot(location.pathname) ? { tabFromRecipes: true } : null;
  history.replaceState({ usr: null, key: randomKey(), idx: 0 }, '', '/recipes');
  history.pushState({ usr, key: randomKey(), idx: 1 }, '', target);
}

export type TabNavigation =
  | { type: 'back' }
  | { type: 'push' | 'replace'; state: NavState | undefined };

/**
 * How a tap on a bottom-navigation tab moves through history, after the usual
 * phone pattern: the recipe list is home, switching between the other tabs
 * does not stack up entries, and Back from any of them returns to the list
 * (with its filters and scroll position, since that is the entry it goes back to).
 */
export function planTabNavigation(currentPath: string, currentState: unknown, target: string): TabNavigation {
  const state = navState(currentState);
  const pathname = currentPath.split('?')[0];
  if (currentPath === target) return { type: 'replace', state: currentState as NavState | undefined };
  if (target === '/recipes' && isTabRoot(pathname) && state.tabFromRecipes) return { type: 'back' };
  if (target === '/recipes') return { type: 'push', state: undefined };
  if (pathname === '/recipes') return { type: 'push', state: { tabFromRecipes: true } };
  if (isTabRoot(pathname)) {
    return { type: 'replace', state: state.tabFromRecipes ? { tabFromRecipes: true } : undefined };
  }
  return { type: 'push', state: undefined };
}
