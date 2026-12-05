// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useCloseOnBack, useGoBack, useSearchParamsState } from './useHistoryNavigation';

// Lets React know this is a test environment, so act() flushes updates.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let router: ReturnType<typeof createBrowserRouter> | undefined;

/** jsdom traverses history asynchronously, as browsers do. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

async function click(label: string) {
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button "${label}"`);
  await act(async () => button.click());
  await settle();
}

async function back() {
  await act(async () => window.history.back());
  await settle();
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function DialogPage() {
  const [open, setOpen] = useState(false);
  const goBack = useGoBack();
  useCloseOnBack(open, () => setOpen(false));
  return (
    <>
      <Where />
      <p data-testid="dialog">{open ? 'open' : 'closed'}</p>
      <button onClick={() => setOpen(true)}>open</button>
      <button onClick={() => setOpen(false)}>close</button>
      <button onClick={() => goBack(1, '/fallback')}>leave</button>
    </>
  );
}

function FilterPage() {
  const [q, setQ] = useSearchParamsState(
    (params) => params.get('q') ?? '',
    (value) => new URLSearchParams(value ? { q: value } : {}),
  );
  return (
    <>
      <Where />
      <p data-testid="q">{q}</p>
      <button onClick={() => setQ(`${q}x`)}>type</button>
    </>
  );
}

async function render(path: string) {
  // A fresh document opened at `path`: no router state, nothing of the app behind.
  window.history.replaceState(null, '', path);
  router = createBrowserRouter([
    { path: '/list', element: <FilterPage /> },
    { path: '/page', element: <DialogPage /> },
    { path: '/fallback', element: <Where /> },
  ]);
  const created = router;
  await act(async () => root.render(<RouterProvider router={created} />));
  await settle();
  return created;
}

const text = (id: string) => container.querySelector(`[data-testid="${id}"]`)?.textContent;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  // Otherwise it keeps answering popstate in the tests that follow.
  router?.dispose();
  router = undefined;
  container.remove();
});

describe('useCloseOnBack', () => {
  it('closes the dialog on Back and stays on the page', async () => {
    const router = await render('/list');
    await act(async () => router.navigate('/page'));
    await settle();

    await click('open');
    expect(text('dialog')).toBe('open');

    await back();
    expect(text('dialog')).toBe('closed');
    expect(text('where')).toBe('/page');

    // The next Back leaves the page, as there is no stale dialog entry.
    await back();
    expect(text('where')).toBe('/list');
  });

  it('takes its entry back off when the dialog is closed another way', async () => {
    const router = await render('/list');
    await act(async () => router.navigate('/page'));
    await settle();

    await click('open');
    await click('close');
    expect(text('dialog')).toBe('closed');

    await back();
    expect(text('where')).toBe('/list');
  });
});

describe('useGoBack', () => {
  it('leaves the page from inside an open dialog in one go', async () => {
    const router = await render('/list');
    await act(async () => router.navigate('/page'));
    await settle();

    await click('open');
    await click('leave');
    expect(text('where')).toBe('/list');
  });

  it('replaces the page when there is nothing of the app behind it', async () => {
    await render('/page');
    const before = window.history.length;
    await click('leave');
    expect(text('where')).toBe('/fallback');
    expect(window.history.length).toBe(before);
  });
});

describe('useSearchParamsState', () => {
  it('writes to the URL without adding entries, and Back restores it', async () => {
    const router = await render('/list');
    await click('type');
    await click('type');
    expect(text('where')).toBe('/list?q=xx');

    await act(async () => router.navigate('/page'));
    await settle();
    await back();
    expect(text('where')).toBe('/list?q=xx');
    expect(text('q')).toBe('xx');
  });

  it('picks up the URL when a new entry clears it on the same page', async () => {
    const router = await render('/list?q=soup');
    expect(text('q')).toBe('soup');
    await act(async () => router.navigate('/list'));
    await settle();
    expect(text('q')).toBe('');
  });
});
