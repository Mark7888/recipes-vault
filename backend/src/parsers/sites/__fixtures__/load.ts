import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));

/** A trimmed copy of a real recipe page; each file names the page it came from. */
export function fixture(name: string): string {
  return fs.readFileSync(path.join(dir, `${name}.html`), 'utf8');
}
