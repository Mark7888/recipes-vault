import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  appPreview,
  injectPreview,
  publicOrigin,
  sharedRecipePreview,
  type LinkPreview,
  type PreviewableRecipe,
} from './link-preview.service.js';

const SHELL = '<!doctype html><html><head>\n    <title>RecipeVault</title>\n  </head><body><div id="root"></div></body></html>';

const base: LinkPreview = { title: 'Lecsó', description: 'A summer classic.', type: 'article' };

function req(headers: Record<string, string> = {}, extra: Partial<Request> = {}): Request {
  return { headers, protocol: 'http', path: '/recipes', ...extra } as unknown as Request;
}

const recipe = (overrides: Partial<PreviewableRecipe> = {}): PreviewableRecipe => ({
  title: 'Lecsó',
  notes: null,
  ingredients: [],
  instructions: [],
  prepTime: null,
  cookTime: null,
  servings: null,
  coverImageId: null,
  images: [],
  ...overrides,
});

describe('injectPreview: indexing', () => {
  it('tells search engines to stay out of a shared recipe page', () => {
    const html = injectPreview(SHELL, { ...base, noindex: true });
    expect(html).toContain('<meta name="robots" content="noindex" />');
  });

  it('leaves the generic app page indexable', () => {
    const html = injectPreview(SHELL, { ...base, type: 'website' });
    expect(html).not.toContain('name="robots"');
  });
});

describe('injectPreview', () => {
  it('replaces the title and puts the meta tags inside <head>', () => {
    const html = injectPreview(SHELL, { ...base, url: 'https://r.example/shared/t' });
    expect(html).toContain('<title>Lecsó</title>');
    expect(html).not.toContain('<title>RecipeVault</title>');
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain('<meta property="og:title" content="Lecsó" />');
    expect(head).toContain('<meta property="og:url" content="https://r.example/shared/t" />');
    expect(html).toContain('<div id="root"></div>');
  });

  it('escapes what a recipe author wrote', () => {
    const html = injectPreview(SHELL, { ...base, title: '"><script>alert(1)</script>', description: `It's <b>"good"</b> & cheap` });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('<title>&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>');
    expect(html).toContain('content="It&#39;s &lt;b&gt;&quot;good&quot;&lt;/b&gt; &amp; cheap"');
  });

  it('writes $ sequences in a title or description literally', () => {
    // Regression: they went through String.replace as replacement patterns,
    // so "$&" repeated the old <title> and "$`" copied the page into <head>.
    const html = injectPreview(SHELL, { ...base, title: 'Costs $5 & $& more', description: "Before $` after $'" });
    expect(html).toContain('<title>Costs $5 &amp; $&amp; more</title>');
    expect(html).toContain('content="Before $` after $&#39;"');
    expect(html.match(/<html>/g)).toHaveLength(1);
  });

  it('still adds the tags to a page without a </head>', () => {
    const html = injectPreview('<title>x</title><p>hi</p>', base);
    expect(html).toContain('og:title');
    expect(html).toContain('<p>hi</p>');
  });

  it('describes the image for every client that reads one', () => {
    const html = injectPreview(SHELL, { ...base, image: { url: 'https://r.example/i.jpg', alt: 'Lecsó', width: 1200, height: 800 } });
    for (const tag of ['og:image', 'og:image:alt', 'twitter:image', 'twitter:image:alt', 'og:image:width', 'og:image:height']) {
      expect(html).toContain(`"${tag}"`);
    }
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it('uses the small card for no image or one under 600px wide', () => {
    expect(injectPreview(SHELL, base)).toContain('content="summary" />');
    expect(injectPreview(SHELL, { ...base, image: { url: 'u', alt: 'a', width: 512 } })).toContain('content="summary" />');
    expect(injectPreview(SHELL, { ...base, image: { url: 'u', alt: 'a', width: 600 } })).toContain('content="summary_large_image" />');
  });
});

describe('publicOrigin', () => {
  it('reads the host and scheme a proxy forwarded, first value only', () => {
    expect(publicOrigin(req({ host: 'backend:3000', 'x-forwarded-host': 'r.example, proxy', 'x-forwarded-proto': 'https, http' }))).toBe(
      'https://r.example',
    );
  });

  it('falls back to Host and the request protocol', () => {
    expect(publicOrigin(req({ host: 'localhost:3000' }))).toBe('http://localhost:3000');
  });

  it('ignores a forwarded scheme that is neither http nor https', () => {
    expect(publicOrigin(req({ host: 'r.example', 'x-forwarded-proto': 'javascript' }))).toBe('http://r.example');
  });

  it.each(['evil.example/"><script>', 'r.example:3000:1', 'a b', 'user@r.example'])(
    'drops a Host that does not look like one: %j',
    (host) => {
      expect(publicOrigin(req({ host }))).toBeUndefined();
    },
  );

  it('prefers PUBLIC_BASE_URL when it is set, without a trailing slash', async () => {
    process.env.PUBLIC_BASE_URL = 'https://recipes.example.com/';
    vi.resetModules();
    try {
      const fresh = await import('./link-preview.service.js');
      expect(fresh.publicOrigin(req({ host: 'evil.example' }))).toBe('https://recipes.example.com');
    } finally {
      delete process.env.PUBLIC_BASE_URL;
    }
  });
});

describe('appPreview', () => {
  it('describes the app, at the URL that was asked for, with the app icon', () => {
    expect(appPreview(req({ host: 'r.example' }, { path: '/recipes/42' } as Partial<Request>))).toEqual({
      title: 'RecipeVault',
      description: expect.any(String),
      url: 'http://r.example/recipes/42',
      image: { url: 'http://r.example/pwa-512x512.png', alt: 'RecipeVault', width: 512, height: 512 },
      type: 'website',
    });
  });

  it('leaves out the URL and image when the origin is unknown', () => {
    const preview = appPreview(req({}));
    expect(preview.url).toBeUndefined();
    expect(preview.image).toBeUndefined();
  });
});

describe('sharedRecipePreview', () => {
  const r = req({ host: 'r.example', 'x-forwarded-proto': 'https' });

  it('is an article that search engines must not index', async () => {
    const preview = await sharedRecipePreview(recipe(), 'tok en', r);
    expect(preview).toMatchObject({ title: 'Lecsó', type: 'article', noindex: true, url: 'https://r.example/shared/tok%20en' });
  });

  it('uses the notes as the description, collapsed and cut at a word', async () => {
    const short = await sharedRecipePreview(recipe({ notes: '  A   summer\n classic. ' }), 't', r);
    expect(short.description).toBe('A summer classic.');

    const long = await sharedRecipePreview(recipe({ notes: 'word '.repeat(100) }), 't', r);
    expect(long.description.length).toBeLessThanOrEqual(201);
    expect(long.description).toMatch(/word…$/);
  });

  it('describes a recipe without notes by its counts, headings not counted', async () => {
    const preview = await sharedRecipePreview(
      recipe({
        ingredients: [{ type: 'section', title: 'Base' }, { amount: '1', unit: 'kg', name: 'paprika' }],
        instructions: [{ step: 1, text: 'Cook.' }, { step: 2, text: 'Eat.' }],
        prepTime: 10,
        cookTime: 30,
        servings: 4,
      }),
      't',
      r,
    );
    expect(preview.description).toBe('1 ingredient · 2 steps · 10 min prep · 30 min cook · Serves 4');
  });

  it('has a generic description for an empty recipe', async () => {
    expect((await sharedRecipePreview(recipe(), 't', r)).description).toBe('A recipe shared from RecipeVault.');
  });

  it('leads with the cover image, else the first one, else the app icon', async () => {
    const images = [
      { id: 'a', filePath: 'a.jpg' },
      { id: 'b', filePath: 'b.jpg' },
    ];
    expect((await sharedRecipePreview(recipe({ images, coverImageId: 'b' }), 't', r)).image?.url).toBe('https://r.example/images/b.jpg');
    expect((await sharedRecipePreview(recipe({ images }), 't', r)).image?.url).toBe('https://r.example/images/a.jpg');
    expect((await sharedRecipePreview(recipe(), 't', r)).image?.url).toBe('https://r.example/pwa-512x512.png');
  });

  it('names an untitled recipe', async () => {
    expect((await sharedRecipePreview(recipe({ title: '   ' }), 't', r)).title).toBe('Recipe');
  });
});
