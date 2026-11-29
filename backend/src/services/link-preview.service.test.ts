import { describe, expect, it } from 'vitest';
import { injectPreview, type LinkPreview } from './link-preview.service.js';

const SHELL = '<!doctype html><html><head>\n    <title>RecipeVault</title>\n  </head><body><div id="root"></div></body></html>';

const base: LinkPreview = { title: 'Lecsó', description: 'A summer classic.', type: 'article' };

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
