import { describe, expect, it } from 'vitest';
import { extractPageText } from './page-text.service.js';

const filler = (word: string) => Array.from({ length: 80 }, (_, i) => `${word}${i}`).join(' ');

describe('extractPageText', () => {
  it('takes the page title, else the first heading', () => {
    expect(extractPageText('<title> Lecsó recept </title><h1>H</h1>', 1000).title).toBe('Lecsó recept');
    expect(extractPageText('<body><h1> Lecsó </h1></body>', 1000).title).toBe('Lecsó');
    expect(extractPageText('<p>x</p>', 1000).title).toBe('');
  });

  it('drops scripts, styles, navigation, headers, footers, forms and hidden content', () => {
    const { text } = extractPageText(
      `<body>
        <nav>Home Recipes About</nav><header>Site header</header>
        <script>var tracking = 1;</script><style>.x{color:red}</style>
        <p>2 eggs</p>
        <aside>Related posts</aside><form><input value="email"><button>Subscribe</button></form>
        <div hidden>secret</div><div aria-hidden="true">icon</div>
        <div class="cookie-banner">We use cookies</div><div id="comments">Nice!</div>
        <footer>© Site</footer>
      </body>`,
      1000,
    );
    expect(text).toBe('2 eggs');
  });

  it('keeps one line per block, with runs of whitespace collapsed', () => {
    const { text } = extractPageText(
      '<body><h2>Ingredients</h2><ul><li>2&nbsp;&nbsp;eggs</li><li>1   cup\tmilk</li></ul><p>Mix<br>well.</p></body>',
      1000,
    );
    expect(text).toBe('Ingredients\n2 eggs\n1 cup milk\nMix\nwell.');
  });

  it('prefers the recipe container when it holds a real amount of text', () => {
    const { text } = extractPageText(
      `<body><div class="promo">${filler('promo')}</div>
        <article><p>${filler('recipe')}</p></article></body>`,
      100_000,
    );
    expect(text).toContain('recipe0');
    expect(text).not.toContain('promo0');
  });

  it('prefers schema.org Recipe markup over a surrounding article', () => {
    const { text } = extractPageText(
      `<body><article><p>${filler('story')}</p>
        <div itemtype="https://schema.org/Recipe"><p>${filler('card')}</p></div></article></body>`,
      100_000,
    );
    expect(text).toContain('card0');
    expect(text).not.toContain('story0');
  });

  it('falls back to the whole body when the containers are nearly empty', () => {
    const { text } = extractPageText(
      `<body><main><p>Loading…</p></main><div class="content"><p>${filler('body')}</p></div></body>`,
      100_000,
    );
    expect(text).toContain('body0');
    expect(text).toContain('Loading…');
  });

  it('cuts the text at maxChars, keeping the start', () => {
    const { text } = extractPageText(`<body><p>${filler('w')}</p></body>`, 50);
    expect(text).toHaveLength(50);
    expect(text.startsWith('w0 w1 w2')).toBe(true);
  });

  it('answers empty text for an empty page', () => {
    expect(extractPageText('', 1000)).toEqual({ title: '', text: '' });
  });
});
