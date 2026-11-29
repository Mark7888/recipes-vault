import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Parser } from '../parsers/types.js';
import type { ParsedRecipe } from '../types/index.js';

vi.mock('../utils/ssrf-guard.js', () => ({ safeGet: vi.fn(), validateUrl: vi.fn() }));
vi.mock('../parsers/registry.js', () => ({ getParser: vi.fn() }));

const { safeGet, validateUrl } = await import('../utils/ssrf-guard.js');
const { getParser } = await import('../parsers/registry.js');
const { captureUrl, fetchPage, parseHtml } = await import('./parser-dispatch.service.js');
const { env } = await import('../config/env.js');

const get = vi.mocked(safeGet);
const validate = vi.mocked(validateUrl);
const parserFor = vi.mocked(getParser);

const JSON_LD_PAGE = `<html><head><title>Page title</title>
  <script type="application/ld+json">{"@type":"Recipe","name":"From JSON-LD","recipeIngredient":["1 egg"],"recipeInstructions":["Boil."]}</script>
</head><body><h1>Heading</h1></body></html>`;

function siteParser(result: Partial<ParsedRecipe> | Error): Parser {
  return {
    domain: 'site.example',
    parse: vi.fn(async () => {
      if (result instanceof Error) throw result;
      return { title: 'From site parser', ingredients: [], instructions: [], imageUrls: [], isFallback: false, ...result };
    }),
  };
}

beforeEach(() => {
  validate.mockImplementation(async (raw: string) => new URL(raw));
});

describe('parseHtml: the capture chain', () => {
  it('asks the site parser first, by domain without www.', async () => {
    const parser = siteParser({ ingredients: [{ amount: '1', unit: '', name: 'egg' }] });
    parserFor.mockReturnValue(parser);

    const result = await parseHtml(JSON_LD_PAGE, 'https://www.site.example/r/1');
    expect(parserFor).toHaveBeenCalledWith('site.example');
    expect(result.title).toBe('From site parser');
  });

  it('falls back to JSON-LD when the site parser throws', async () => {
    parserFor.mockReturnValue(siteParser(new Error('markup changed')));
    expect((await parseHtml(JSON_LD_PAGE, 'https://site.example/r/1')).title).toBe('From JSON-LD');
  });

  it('falls back to JSON-LD when the site parser finds no ingredients and no steps', async () => {
    // Regression: a parser outrun by a site redesign returned an empty recipe,
    // and the JSON-LD on the same page was never looked at.
    parserFor.mockReturnValue(siteParser({}));
    const result = await parseHtml(JSON_LD_PAGE, 'https://site.example/r/1');
    expect(result.title).toBe('From JSON-LD');
    expect(result.ingredients).toHaveLength(1);
  });

  it("keeps the site parser's empty result over the generic fallback when there is no JSON-LD either", async () => {
    parserFor.mockReturnValue(siteParser({ imageUrls: ['https://site.example/cover.jpg'] }));
    const result = await parseHtml('<html><head><title>T</title></head></html>', 'https://site.example/r/1');
    expect(result).toMatchObject({ title: 'From site parser', imageUrls: ['https://site.example/cover.jpg'] });
  });

  it('uses JSON-LD for a site without a parser', async () => {
    parserFor.mockReturnValue(undefined);
    expect((await parseHtml(JSON_LD_PAGE, 'https://other.example/')).title).toBe('From JSON-LD');
  });

  describe('the title-and-images fallback', () => {
    beforeEach(() => parserFor.mockReturnValue(undefined));

    it('takes the page title, else the first heading', async () => {
      expect((await parseHtml('<title> My page </title><h1>H</h1>', 'https://x.example/')).title).toBe('My page');
      expect((await parseHtml('<h1> First </h1><h1>Second</h1>', 'https://x.example/')).title).toBe('First');
      expect((await parseHtml('<p>nothing</p>', 'https://x.example/')).title).toBe('Untitled Recipe');
    });

    it('takes only the page title, not the titles inside inline SVG icons', async () => {
      const page = '<html><head><title>Real title</title></head><body><svg><title>Close</title></svg></body></html>';
      expect((await parseHtml(page, 'https://x.example/')).title).toBe('Real title');
    });

    it('marks the result as a fallback with no ingredients or steps', async () => {
      expect(await parseHtml('<title>T</title>', 'https://x.example/a')).toMatchObject({
        isFallback: true,
        ingredients: [],
        instructions: [],
        sourceUrl: 'https://x.example/a',
      });
    });

    it('collects absolute image URLs, skipping small and duplicate ones', async () => {
      const page = `
        <img src="/big.jpg">
        <img src="https://cdn.example/photo.jpg" width="800" height="600">
        <img src="/icon.png" width="32" height="32">
        <img src="/banner.png" width="600" height="50">
        <img src="/big.jpg">
        <img>`;
      const { imageUrls } = await parseHtml(page, 'https://x.example/recipes/1');
      expect(imageUrls).toEqual(['https://x.example/big.jpg', 'https://cdn.example/photo.jpg']);
    });

    it('stops at 15 images', async () => {
      const page = Array.from({ length: 30 }, (_, i) => `<img src="/i${i}.jpg">`).join('');
      expect((await parseHtml(page, 'https://x.example/')).imageUrls).toHaveLength(15);
    });
  });
});

describe('fetchPage', () => {
  it('fetches through the SSRF guard with the configured timeout and size cap', async () => {
    get.mockResolvedValue({ url: 'https://x.example/r', response: { data: '<html></html>' } } as never);
    const page = await fetchPage('https://x.example/r');

    expect(validate).toHaveBeenCalledWith('https://x.example/r');
    expect(get).toHaveBeenCalledWith(
      'https://x.example/r',
      expect.objectContaining({ timeout: env.FETCH_TIMEOUT_MS, maxContentLength: env.FETCH_MAX_BYTES }),
    );
    expect(page).toEqual({ url: 'https://x.example/r', html: '<html></html>' });
  });

  it('throws for a URL the guard refuses, without fetching', async () => {
    validate.mockRejectedValue(new Error('Target IP address is in a private range'));
    await expect(fetchPage('http://127.0.0.1/')).rejects.toThrow('private');
    expect(get).not.toHaveBeenCalled();
  });

  it('reports a failed fetch as no HTML rather than an error', async () => {
    get.mockRejectedValue(new Error('timeout'));
    await expect(fetchPage('https://x.example/r')).resolves.toEqual({ url: 'https://x.example/r', html: null });
  });
});

describe('captureUrl', () => {
  it("still makes a recipe of a page that couldn't be fetched, and says so", async () => {
    get.mockRejectedValue(new Error('ECONNRESET'));
    const recipe = await captureUrl('https://x.example/r');
    expect(recipe).toMatchObject({ isFallback: true, sourceUrl: 'https://x.example/r', notes: "Couldn't fetch this page." });
  });

  it('parses a fetched page', async () => {
    parserFor.mockReturnValue(undefined);
    get.mockResolvedValue({ url: 'https://x.example/r', response: { data: JSON_LD_PAGE } } as never);
    expect((await captureUrl('https://x.example/r')).title).toBe('From JSON-LD');
  });
});
